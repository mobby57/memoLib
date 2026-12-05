import { E2E_DATABASE_URL } from "./e2e/e2e-env";
import { defineConfig } from "@playwright/test";

/**
 * Config dediee au smoke test de la plomberie E2E.
 * Ne charge PAS les tests metier (tests/ux) qui dependent de Clerk.
 * Utilisee par scripts/e2e-proof.ps1 pour valider l'infrastructure.
 */
export default defineConfig({
  testDir: "./e2e",
  testMatch: "smoke.spec.ts",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [
    ["./reporters/redacted-json.ts", { outputFile: "artifacts/e2e-proof/e2e-report.json" }],
    ["list"],
  ],
  use: {
    baseURL: "http://localhost:3456",
    extraHTTPHeaders: {
      "x-e2e-user": Buffer.from(JSON.stringify({ userId: "user_lawyer_e2e" })).toString("base64"),
    },
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  webServer: {
    env: { E2E_AUTH_BYPASS: "1", DATABASE_URL: E2E_DATABASE_URL },
    command: "npm run dev -- --port 3456",
    url: "http://localhost:3456",
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});