#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, 'maturity-config.json'), 'utf8'));
const reports = path.join(root, 'reports');
fs.mkdirSync(reports, { recursive: true });
const historyFile = path.join(reports, 'maturity-history.json');

function exists(p) { return fs.existsSync(path.join(root, p)); }
const commandResults = [];
const logDir = path.join(reports, 'command-logs');
fs.mkdirSync(logDir, { recursive: true });

function redactOutput(value) {
  let output = String(value || '');
  const sensitiveValues = Object.entries(process.env)
    .filter(([key, val]) => /(SECRET|TOKEN|PASSWORD|PRIVATE_KEY|DATABASE_URL|API_KEY)/i.test(key) && val && val.length >= 5)
    .map(([, val]) => val)
    .sort((a, b) => b.length - a.length);
  for (const secret of sensitiveValues) output = output.split(secret).join('[REDACTED]');
  return output
    .replace(/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/sk_(?:live|test)_[A-Za-z0-9]+/g, '[REDACTED_STRIPE_KEY]');
}

function runCommand(id, command) {
  const result = spawnSync(command, {
    cwd: root, shell: true, encoding: 'utf8', env: process.env,
    timeout: 15 * 60 * 1000, maxBuffer: 20 * 1024 * 1024,
  });
  const stdout = redactOutput(result.stdout);
  const stderr = redactOutput(result.stderr);
  const exitCode = typeof result.status === 'number' ? result.status : null;
  const status = !result.error && exitCode === 0 ? 'PASSED' : 'FAILED';
  const logName = id.replace(/[^a-z0-9_-]/gi, '-') + '.log';
  const logPath = path.join(logDir, logName);
  fs.writeFileSync(logPath, [
    'CONTROL: ' + id, 'COMMAND: ' + command, 'STATUS: ' + status,
    'EXIT_CODE: ' + (exitCode === null ? 'unavailable' : exitCode),
    result.error ? 'SPAWN_ERROR: ' + redactOutput(result.error.message) : '',
    '', '--- STDOUT ---', stdout, '', '--- STDERR ---', stderr, '',
  ].join('\n'));
  const entry = {
    id, command, status, exitCode,
    log: path.relative(root, logPath).replace(/\\/g, '/'),
    spawnError: result.error ? redactOutput(result.error.message) : null,
  };
  commandResults.push(entry);
  console.log('[MATURITY] ' + id + ': ' + status + ' (exit=' + (exitCode ?? 'n/a') + ')');
  return entry;
}

function runScript(id, name) {
  if (!scriptExists(name)) {
    const entry = { id, command: 'npm run ' + name, status: 'NOT_CONFIGURED', exitCode: null, log: null };
    commandResults.push(entry);
    console.log('[MATURITY] ' + id + ': NOT_CONFIGURED');
    return entry;
  }
  return runCommand(id, 'npm run ' + name);
}

function runFirstPassing(id, names) {
  const configured = names.filter(scriptExists);
  if (!configured.length) {
    const entry = { id, command: names.map(n => 'npm run ' + n).join(' OR '), status: 'NOT_CONFIGURED', exitCode: null, log: null };
    commandResults.push(entry);
    console.log('[MATURITY] ' + id + ': NOT_CONFIGURED');
    return entry;
  }
  let last;
  for (const name of configured) {
    last = runCommand(id + '-' + name.replace(/[^a-z0-9_-]/gi, '-'), 'npm run ' + name);
    if (last.status === 'PASSED') return { ...last, id };
  }
  return { ...last, id };
}
function scriptExists(name) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    return Boolean(pkg.scripts && pkg.scripts[name]);
  } catch { return false; }
}

const domains = {};
const blockers = [];

// Every control has an explicit state and a retained, redacted execution log.
const unitTests = runScript('unit-tests', 'test:ci');
const criticalE2e = runScript('critical-e2e', 'test:e2e-critical');
const tenantIsolation = runScript('cross-tenant', 'test:tenant-isolation');
const productionBuild = runScript('production-build', 'build');

const unverified = [];
const securityCheck = runFirstPassing('security', ['test:security', 'security:audit']);
const legalCheck = runFirstPassing('legal-deadlines', ['test:legal', 'test:deadlines', 'test:legal-deadlines']);
const emailCheck = runFirstPassing('email', ['email:test', 'email:test:demo']);

domains.tests = unitTests.status === 'PASSED' && criticalE2e.status === 'PASSED' ? 100 : 0;
domains.production = productionBuild.status === 'PASSED' ? 100 : 0;
domains.security = securityCheck.status === 'PASSED' ? 100 : 0;
domains.legal = legalCheck.status === 'PASSED' ? 100 : 0;
domains.email = emailCheck.status === 'PASSED' ? 100 : 0;
for (const key of ['documents', 'ai', 'functional']) {
  domains[key] = null;
  unverified.push(key);
  commandResults.push({ id: key, command: null, status: 'NOT_VERIFIED', exitCode: null, log: null });
}

if (productionBuild.status !== 'PASSED') blockers.push('production-build');
if (unitTests.status !== 'PASSED') blockers.push('unit-tests');
if (criticalE2e.status !== 'PASSED') blockers.push('critical-e2e');
if (legalCheck.status !== 'PASSED') blockers.push('legal-deadlines');
if (tenantIsolation.status !== 'PASSED') blockers.push('cross-tenant');

const score = Object.entries(config.weights).reduce((sum, [key, weight]) => sum + (domains[key] || 0) * weight, 0) / 1000;
const level = Math.round(score * 10) / 10;

function stage(n) {
  if (n >= 9) return 'SaaS mature';
  if (n >= 8) return 'Production';
  if (n >= 7) return 'MVP commercial / pilote';
  if (n >= 6) return 'MVP technique';
  if (n >= 5) return 'Pré-MVP avancé';
  if (n >= 3) return 'Prototype fonctionnel';
  return 'Prototype';
}

let history = [];
if (fs.existsSync(historyFile)) {
  try { history = JSON.parse(fs.readFileSync(historyFile, 'utf8')); } catch { history = []; }
}
history.push({ date: new Date().toISOString(), score: level });
history = history.slice(-30);
fs.writeFileSync(historyFile, JSON.stringify(history, null, 2));

function eta(target) {
  if (level >= target) return 'ATTEINT';
  if (history.length < 3) return 'historique insuffisant';
  const a = history[0], b = history[history.length - 1];
  const days = Math.max(1, (new Date(b.date) - new Date(a.date)) / 86400000);
  const velocity = (b.score - a.score) / days;
  if (velocity <= 0) return 'indéterminée';
  return `~${((target - level) / velocity).toFixed(1)} jours`;
}

// Aucun GO tant qu'un domaine est non vérifié ou qu'un blocage est actif.
const clear = blockers.length === 0 && unverified.length === 0;
const pilot = level >= config.thresholds.pilot && clear;
const production = level >= config.thresholds.production && clear;
const verdict = production ? 'GO PRODUCTION' : pilot ? 'GO PILOTE' : 'NO-GO';
const report = { generatedAt: new Date().toISOString(), level, stage: stage(level), domains, unverified, blockers, checks: commandResults, eta: { mvp: eta(config.thresholds.mvp), pilot: eta(config.thresholds.pilot), production: eta(config.thresholds.production), mature: eta(config.thresholds.mature) }, verdict };
fs.writeFileSync(path.join(reports, 'maturity.json'), JSON.stringify(report, null, 2));

const md = `# MemoLib — Maturity Report\n\n**${level}/10 — ${stage(level)}**\n\n## Domaines\n\n| Domaine | Score |\n|---|---:|\n${Object.entries(domains).map(([k,v]) => `| ${k} | ${v === null ? 'NON VÉRIFIÉ' : v + '%'} |`).join('\n')}\n\n## Blockers\n\n${blockers.length ? blockers.map(b => `- 🔴 ${b}`).join('\n') : '- 🟢 Aucun blocker détecté'}\n\n## ETA\n\n- MVP: ${eta(config.thresholds.mvp)}\n- Pilote: ${eta(config.thresholds.pilot)}\n- Production: ${eta(config.thresholds.production)}\n- Mature: ${eta(config.thresholds.mature)}\n\n## Verdict\n\n**${verdict}**\n`;
fs.writeFileSync(path.join(reports, 'maturity.md'), md);
console.log(md);
if (process.env.CI === 'true' && blockers.length) process.exit(1);
