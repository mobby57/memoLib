#!/usr/bin/env node
/**
 * Génère docs/STATE.md : état factuel du dépôt, en LECTURE SEULE.
 *
 * - Ne lance ni build, ni test, ni migration. Ne lit aucun fichier .env*.
 * - N'écrit que docs/STATE.md.
 * - Chaque ligne cite sa preuve (fichier:ligne). Un contrôle qui ne trouve pas
 *   sa cible est "NON VÉRIFIÉ", jamais "FERMÉ".
 * - Ce rapport ne remplace pas la validation indépendante : il détecte des motifs
 *   dans le code, il ne prouve ni la sécurité ni le bon fonctionnement.
 *
 * Usage : node scripts/state-report.js
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const OUT = path.join(root, 'docs', 'STATE.md');
const SKIP = new Set(['node_modules', '.next', '.git', 'coverage', 'bin', 'obj', '_archive']);

const rel = p => path.relative(root, p).split(path.sep).join('/');
const read = p => { try { return fs.readFileSync(path.join(root, p), 'utf8'); } catch { return null; } };
const lines = txt => (txt || '').split(/\r?\n/);

function git(cmd) {
  try { return execSync(`git ${cmd}`, { cwd: root, encoding: 'utf8' }).trim(); } catch { return 'inconnu'; }
}

function walk(dir, filter, acc = []) {
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return acc; }
  for (const e of entries) {
    if (SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full, filter, acc);
    else if (filter(full)) acc.push(full);
  }
  return acc;
}

const isTest = f => /__tests__|\.test\.|\.spec\.|[\\/]tests?[\\/]|[\\/]e2e[\\/]/.test(f);
const srcFiles = walk(path.join(root, 'src'), f => /\.(ts|tsx)$/.test(f));
const prodFiles = srcFiles.filter(f => !isTest(f));

function findLine(file, regex) {
  const l = lines(read(file));
  for (let i = 0; i < l.length; i++) if (regex.test(l[i])) return `${file}:${i + 1}`;
  return null;
}

const checks = [];
// status: OUVERT | FERMÉ | NON VÉRIFIÉ ; basis: PROUVÉ (motif lu dans le code) | NON VÉRIFIÉ
function add(id, priority, title, status, evidence) {
  checks.push({ id, priority, title, status, evidence });
}

// --- C1 : repli silencieux du client système
{
  const f = 'src/lib/prisma.ts';
  const at = findLine(f, /if\s*\(\s*!systemUrl\s*\)\s*return\s+prisma/);
  if (read(f) === null) add('C1', 'P0', 'getSystemPrisma sans repli silencieux', 'NON VÉRIFIÉ', `${f} introuvable`);
  else if (at) add('C1', 'P0', 'getSystemPrisma sans repli silencieux', 'OUVERT', `${at} : retourne le client standard si SYSTEM_DATABASE_URL est absent`);
  else add('C1', 'P0', 'getSystemPrisma sans repli silencieux', 'NON VÉRIFIÉ', `${f} : motif de repli non trouvé, relecture humaine requise`);
}

// --- C2 : PrismaClient instancié hors du module central
{
  const hits = [];
  for (const f of prodFiles) {
    const r = rel(f);
    if (r === 'src/lib/prisma.ts') continue;
    const at = findLine(r, /new\s+PrismaClient\s*\(/);
    if (at) hits.push(at);
  }
  add('C2', 'P0', 'Aucun new PrismaClient() hors src/lib/prisma.ts (hors tests)',
    hits.length ? 'OUVERT' : 'FERMÉ',
    hits.length ? `${hits.length} occurrence(s), ex. ${hits.slice(0, 4).join(' ; ')}` : 'aucune occurrence trouvée');
}

// --- C3 : limitation de débit sans Redis
{
  const f = 'src/lib/rate-limit.ts';
  const txt = read(f);
  if (txt === null) add('C3', 'P0', 'Rate limiting refusé en production sans Redis (tous types)', 'NON VÉRIFIÉ', `${f} introuvable`);
  else {
    const l = lines(txt);
    const i = l.findIndex(x => /if\s*\(\s*!redis\s*\)/.test(x));
    if (i < 0) add('C3', 'P0', 'Rate limiting refusé en production sans Redis (tous types)', 'NON VÉRIFIÉ', `${f} : bloc !redis non trouvé`);
    else {
      const block = l.slice(i, i + 14).join('\n');
      const aiOnly = /type\s*===\s*['"]ai['"]/.test(block) && /success:\s*true/.test(block);
      add('C3', 'P0', 'Rate limiting refusé en production sans Redis (tous types)',
        aiOnly ? 'OUVERT' : 'NON VÉRIFIÉ',
        aiOnly ? `${f}:${i + 1} : seul le type 'ai' échoue en production, les autres retournent success: true` : `${f}:${i + 1} : relecture humaine requise`);
    }
  }
}

// --- C4 : authentification des crons
{
  const dir = path.join(root, 'src/app/api/cron');
  const crons = walk(dir, f => /route\.ts$/.test(f));
  const tokenInUrl = [];
  let timing = 0;
  for (const f of crons) {
    const t = read(rel(f)) || '';
    if (/searchParams\.get\(\s*['"]token['"]\s*\)/.test(t)) tokenInUrl.push(path.basename(path.dirname(f)));
    if (/timingSafeEqual/.test(t)) timing++;
  }
  add('C4a', 'P1', 'Secret des crons jamais accepté dans l\'URL', crons.length === 0 ? 'NON VÉRIFIÉ' : tokenInUrl.length ? 'OUVERT' : 'FERMÉ',
    crons.length === 0 ? 'aucun cron trouvé' : `${tokenInUrl.length}/${crons.length} cron(s) acceptent ?token= : ${tokenInUrl.join(', ') || 'aucun'}`);
  add('C4b', 'P1', 'Comparaison du secret des crons à temps constant', crons.length === 0 ? 'NON VÉRIFIÉ' : timing === crons.length ? 'FERMÉ' : 'OUVERT',
    `${timing}/${crons.length} cron(s) utilisent timingSafeEqual`);
}

// --- C5 : double ordonnancement des crons
{
  const vercel = read('vercel.json');
  const gh = read('.github/workflows/daily-crons.yml');
  if (vercel === null || gh === null) add('C5', 'P0', 'Un seul ordonnanceur par cron', 'NON VÉRIFIÉ', 'vercel.json ou daily-crons.yml introuvable');
  else {
    let v = [];
    try { v = (JSON.parse(vercel).crons || []).map(c => c.path); } catch { /* ignore */ }
    const g = [...gh.matchAll(/\/api\/cron\/([a-z0-9-]+)/g)].map(m => `/api/cron/${m[1]}`);
    const both = [...new Set(g.filter(p => v.includes(p)))];
    add('C5', 'P0', 'Un seul ordonnanceur par cron', both.length ? 'OUVERT' : 'FERMÉ',
      both.length ? `déclarés dans vercel.json ET daily-crons.yml : ${both.join(', ')}` : 'aucun cron déclaré dans les deux. Exécution réelle non vérifiée');
  }
}

// --- C6 : decrypt silencieux
{
  const f = 'src/lib/security/encryption.ts';
  const txt = read(f);
  if (txt === null) add('C6', 'P1', 'decrypt() échoue explicitement', 'NON VÉRIFIÉ', `${f} introuvable`);
  else {
    const at = findLine(f, /return\s+encryptedText/);
    add('C6', 'P1', 'decrypt() échoue explicitement', /catch[\s\S]{0,300}return\s+encryptedText/.test(txt) ? 'OUVERT' : 'NON VÉRIFIÉ',
      at ? `${at} : retourne la valeur d'origine si le déchiffrement échoue` : 'motif non trouvé');
  }
}

// --- C7 : dépendance Vercel Blob
{
  const f = 'src/lib/security/document-storage.ts';
  const at = findLine(f, /@vercel\/blob/);
  add('C7', 'P1', 'Stockage documentaire indépendant de Vercel', read(f) === null ? 'NON VÉRIFIÉ' : at ? 'OUVERT' : 'FERMÉ',
    at ? `${at} : import de @vercel/blob` : read(f) === null ? `${f} introuvable` : 'aucun import @vercel/blob');
}

// --- C8 : upload du portail : antivirus + checklist dans le même chemin
{
  const a = 'src/app/api/client/documents/upload/route.ts';
  const b = 'src/app/api/client/dossiers/[id]/upload/route.ts';
  const ta = read(a), tb = read(b);
  if (ta === null || tb === null) add('C8', 'P1', 'Upload portail : antivirus ET mise à jour de checklist dans une même route', 'NON VÉRIFIÉ', 'route introuvable');
  else {
    const av = r => /antivirus|scanDocument|scan[A-Z]\w*|virusScan/i.test(r);
    const cl = r => /checklist/i.test(r);
    const unified = (av(ta) && cl(ta)) || (av(tb) && cl(tb));
    add('C8', 'P1', 'Upload portail : antivirus ET mise à jour de checklist dans une même route', unified ? 'FERMÉ' : 'OUVERT',
      `${a} antivirus=${av(ta)} checklist=${cl(ta)} ; ${b} antivirus=${av(tb)} checklist=${cl(tb)}`);
  }
}

// --- C9 : événement de facturation
{
  const f = 'src/lib/billing/usage-billing-safe.ts';
  const txt = read(f);
  if (txt === null) add('C9', 'P1', 'Facturation déclenchée sur « dossier complété » (pas à l\'intake)', 'NON VÉRIFIÉ', `${f} introuvable`);
  else {
    const onIntake = /clientCompletedAt\s*:\s*\{\s*not\s*:\s*null/.test(txt);
    const onChecklist = /checklistComplete|validated|dossierComplete/.test(txt);
    const at = findLine(f, /clientCompletedAt\s*:\s*\{\s*not/);
    add('C9', 'P1', 'Facturation déclenchée sur « dossier complété » (pas à l\'intake)', onIntake && !onChecklist ? 'OUVERT' : 'NON VÉRIFIÉ',
      onIntake && !onChecklist ? `${at} : condition = clientCompletedAt (soumission du formulaire), aucune condition de checklist` : 'relecture humaine requise');
  }
}

// --- C10 : progression dans la liste des dossiers
{
  const f = 'src/app/[locale]/dossiers/page.tsx';
  const txt = read(f);
  if (txt === null) add('C10', 'P2', 'Liste des dossiers : progression des pièces visible', 'NON VÉRIFIÉ', `${f} introuvable`);
  else add('C10', 'P2', 'Liste des dossiers : progression des pièces visible', /checklist/i.test(txt) ? 'NON VÉRIFIÉ' : 'OUVERT',
    /checklist/i.test(txt) ? `${f} mentionne checklist, affichage à vérifier` : `${f} : aucune mention de checklist`);
}

// --- C11 : données fictives dans l'écran de production
{
  const f = 'src/app/[locale]/dossiers/page.tsx';
  const txt = read(f);
  if (txt === null) add('C11', 'P2', 'Aucune donnée fictive utilisée dans la liste des dossiers', 'NON VÉRIFIÉ', `${f} introuvable`);
  else {
    const l = lines(txt);
    const used = l.map((x, i) => ({ x, i })).filter(o => /MOCK_[A-Z_]+\.map\(/.test(o.x));
    add('C11', 'P2', 'Aucune donnée fictive utilisée dans la liste des dossiers', used.length ? 'OUVERT' : 'FERMÉ',
      used.length ? `${f}:${used[0].i + 1} : ${used[0].x.trim()}` : 'aucun MOCK_*.map trouvé');
  }
}

// --- C12 : les écrans appellent-ils la checklist ?
{
  const hits = [];
  for (const f of prodFiles) {
    const r = rel(f);
    if (r.startsWith('src/app/api/')) continue;
    const at = findLine(r, /\/checklist/);
    if (at) hits.push(at);
  }
  add('C12', 'P2', 'Un écran appelle les routes /checklist', hits.length ? 'FERMÉ' : 'OUVERT',
    hits.length ? `${hits.length} appel(s), ex. ${hits.slice(0, 3).join(' ; ')}` : 'aucun appel à /checklist hors src/app/api');
}

// --- C13 : passerelle portail Railway / application locale
{
  const hits = [];
  for (const f of prodFiles) {
    const r = rel(f);
    const at = findLine(r, /local-agent|sync-agent|portal-sync|on-?prem(ise)?\b/i);
    if (at) hits.push(at);
  }
  add('C13', 'P1', 'Mécanisme de transfert portail → application locale', hits.length ? 'NON VÉRIFIÉ' : 'OUVERT',
    hits.length ? `motifs trouvés, à relire : ${hits.slice(0, 3).join(' ; ')}` : 'aucun motif local-agent / sync-agent / portal-sync / on-prem trouvé (recherche par mots-clés)');
}

// --- C14 : test d'isolation entre cabinets disponible
{
  let scripts = {};
  try { scripts = JSON.parse(read('package.json')).scripts || {}; } catch { /* ignore */ }
  const has = Object.keys(scripts).some(k => /tenant|isolation|rls/i.test(k));
  add('C14', 'P0', 'Script npm de test d\'isolation entre cabinets', has ? 'NON VÉRIFIÉ' : 'OUVERT',
    has ? 'un script existe, résultat non exécuté par ce rapport' : 'aucun script contenant tenant / isolation / rls dans package.json');
}

// --- Rendu
const head = git('rev-parse HEAD');
const branch = git('branch --show-current');
const dirty = git('status --short').split(/\r?\n/).filter(Boolean).length;
const now = new Date().toISOString();

const icon = s => (s === 'OUVERT' ? '🔴 OUVERT' : s === 'FERMÉ' ? '🟢 FERMÉ' : '⚪ NON VÉRIFIÉ');
const open = checks.filter(c => c.status === 'OUVERT');
const p0open = open.filter(c => c.priority === 'P0').length;

const promises = [
  ['Le client dépose ses informations et pièces par le portail web', ['C8']],
  ['L\'avocat voit en quelques clics où en est chaque dossier', ['C10', 'C12']],
  ['Le dossier est payé lorsqu\'il est complété', ['C9']],
  ['L\'application reste locale chez l\'avocat, seul le portail est sur Railway', ['C13']],
  ['Les données d\'un cabinet sont isolées des autres', ['C1', 'C2', 'C14']],
  ['Les fichiers sont contrôlés avant tout traitement', ['C8']],
];
const promiseState = ids => {
  const s = ids.map(i => checks.find(c => c.id === i).status);
  if (s.every(x => x === 'FERMÉ')) return 'Tenue selon le motif détecté (à confirmer par test indépendant)';
  if (s.some(x => x === 'OUVERT')) return 'Non tenue en l\'état';
  return 'Non vérifiée';
};

let md = '';
md += '# MemoLib : état du dépôt (généré)\n\n';
md += `> Fichier généré par \`scripts/state-report.js\`. Ne pas éditer à la main.\n\n`;
md += `- Date : ${now}\n- Branche : \`${branch}\`\n- HEAD : \`${head}\`\n- Fichiers non commités : ${dirty}\n\n`;
md += '## Limites de ce document\n\n';
md += '- Il détecte des motifs dans le code (PROUVÉ = motif lu à la ligne citée). Il n\'exécute aucun test, build ou migration.\n';
md += '- « FERMÉ » signifie que le motif d\'anomalie n\'a pas été trouvé, pas que le point est sécurisé.\n';
md += '- Il ne dit rien de la production, de Railway, de Vercel, de Cloudflare ni de la base PostgreSQL.\n';
md += '- Il ne remplace pas la validation indépendante (agent distinct ou humain relisant le diff et relançant les tests).\n\n';
md += `## Synthèse\n\n- Contrôles ouverts : ${open.length}/${checks.length} dont P0 : ${p0open}\n`;
md += `- Décision : **NO-GO données réelles** tant qu'un P0 est ouvert ou non vérifié\n\n`;
md += '## Contrôles\n\n| ID | Priorité | Contrôle | État | Preuve |\n|---|---|---|---|---|\n';
for (const c of checks) md += `| ${c.id} | ${c.priority} | ${c.title} | ${icon(c.status)} | ${String(c.evidence).replace(/\|/g, '\\|')} |\n`;
md += '\n## Promesse commerciale\n\n| Promesse | État | Contrôles liés |\n|---|---|---|\n';
for (const [p, ids] of promises) md += `| ${p} | ${promiseState(ids)} | ${ids.join(', ')} |\n`;
md += '\n## Points hors de portée de ce rapport (à vérifier par un humain)\n\n';
md += '- Rôles et politiques RLS réellement installés dans PostgreSQL.\n';
md += '- Fournisseur qui sert le domaine de production, rôle de Cloudflare, base utilisée par chaque déploiement.\n';
md += '- Présence (sans valeur) des variables Railway et approbation requise sur l\'environnement GitHub `production`.\n';
md += '- Journaux d\'exécution réels des crons et des webhooks.\n';
md += '- Sauvegarde et restauration testées.\n';
md += '- Parcours client de bout en bout avec deux cabinets distincts.\n\n';
md += 'Rapport détaillé : `docs/security-audits/MEMOLIB-GAP-ANALYSIS.md`.\n';

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, md, 'utf8');
console.log(`docs/STATE.md écrit (${checks.length} contrôles, ${open.length} ouverts, ${p0open} P0 ouverts)`);
