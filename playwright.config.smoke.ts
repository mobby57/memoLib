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
    baseURL: "http://localhost:3000",
    extraHTTPHeaders: {
      "x-e2e-user": Buffer.from(JSON.stringify({ userId: "user_lawyer_e2e" })).toString("base64"),
    },
    trace: "off",
    video: "off",
    screenshot: "off",
  },
  webServer: {
    env: { E2E_AUTH_BYPASS: "1" },
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});