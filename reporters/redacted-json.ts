import type { Reporter, TestCase, TestResult, FullConfig, Suite, FullResult } from "@playwright/test/reporter";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createHash } from "node:crypto";

const REDACTIONS = ["emails","clerk_user_id","clerk_org_id","stripe_customer_id","stripe_payment_intent_id","invitation_token","invitation_url","session_token","uploaded_file_content","error_message"];

export function redactEmail(s: string): string {
  return s.replace(/[\w.+-]+@(?!example\.test)[\w-]+\.[\w.-]+/g, (m) => `user-${createHash("sha256").update(m).digest("hex").slice(0,8)}@example.test`);
}
export function redactInvitation(s: string): string {
  return s.replace(/(\/invit[^/\s]*\/)[^\s?#]+/gi, "$1[redacted]").replace(/([?&](?:token|invitation|code)=)[^&\s]+/gi, "$1[redacted]");
}
export function redactIds(s: string): string {
  return s.replace(/\b(?:user|org|cus|pi|evt|sub|in)_[A-Za-z0-9]{6,}\b/g, (m) => `${m.split("_")[0]}_[redacted]`);
}
export function redact(s: string): string { return redactIds(redactInvitation(redactEmail(s))); }

function hashError(err: unknown) {
  if (!err) return undefined;
  const m = err instanceof Error ? err.message : String(err);
  const s = err instanceof Error && err.stack ? err.stack.split("\n")[0] : "";
  return { type: err instanceof Error ? err.name : "UnknownError", hash: createHash("sha256").update(m + s).digest("hex").slice(0,16) };
}

export default class RedactedJsonReporter implements Reporter {
  private scenarios: any[] = [];
  private startedAt = new Date();
  private outputFile: string;
  private services: Record<string,string> = {};
  private workers = 1;

  constructor(opts: { outputFile?: string } = {}) {
    this.outputFile = resolve(opts.outputFile ?? "artifacts/e2e-proof/e2e-report.json");
  }
  onBegin(c: FullConfig) {
    this.startedAt = new Date();
    this.services = {
      db: process.env.E2E_DB ?? "postgres-testcontainer",
      blob: process.env.E2E_BLOB ?? "local-mock",
      stripe: process.env.E2E_STRIPE ?? "test-mode",
      clerk: process.env.E2E_CLERK ?? "test-instance",
      ai: process.env.E2E_AI ?? "mock",
      email: process.env.E2E_EMAIL ?? "mailpit",
    };
    this.workers = c.workers;
  }
  onTestEnd(t: TestCase, r: TestResult) {
    const steps: any[] = [];
    const walk = (s: any) => {
      if (s.title && s.title.trim() && !s.title.startsWith("Before Hooks") && !s.title.startsWith("After Hooks")) {
        steps.push({ title: redact(s.title), status: s.status ?? "passed", durationMs: Math.round(s.duration ?? 0) });
      }
      (s.steps ?? []).forEach(walk);
    };
    (r.steps ?? []).forEach(walk);
    this.scenarios.push({
      name: redact(t.titlePath().join(" > ")),
      file: t.location.file,
      project: t.parent?.project()?.name ?? "default",
      status: r.status,
      durationMs: Math.round(r.duration),
      retries: r.retry,
      steps,
      error: r.status === "failed" ? hashError(r.error) : undefined,
    });
  }
  onEnd(res: FullResult) {
    const f = new Date();
    const out = {
      schemaVersion: 1,
      run: { startedAt: this.startedAt.toISOString(), finishedAt: f.toISOString(), durationMs: f.getTime() - this.startedAt.getTime(), commit: process.env.GITHUB_SHA ?? null, branch: process.env.GITHUB_REF_NAME ?? null, env: "isolated-e2e", workers: this.workers },
      services: this.services,
      summary: { total: this.scenarios.length, passed: this.scenarios.filter(s => s.status === "passed").length, failed: this.scenarios.filter(s => s.status === "failed").length, skipped: this.scenarios.filter(s => s.status === "skipped").length },
      scenarios: this.scenarios.sort((a,b) => a.name.localeCompare(b.name)),
      redactions: REDACTIONS,
    };
    mkdirSync(dirname(this.outputFile), { recursive: true });
    writeFileSync(this.outputFile, JSON.stringify(out, null, 2), "utf8");
    console.log(`[redacted-json] ${out.summary.passed}/${out.summary.total} -> ${this.outputFile}`);
  }
}