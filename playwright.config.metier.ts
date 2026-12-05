import { E2E_DATABASE_URL } from "./e2e/e2e-env";
import { defineConfig } from "@playwright/test";

/**
 * Tests metier E2E (isolation, bypass). Les acteurs sont definis dans chaque
 * spec (un en-tete x-e2e-user par contexte). La base E2E doit etre migree et
 * seedee au prealable (prisma/seed-e2e.ts). Port dedie : 3456.
 */
const PORT = 3456;

export default defineConfig({
  testDir: "./e2e/metier",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-results-metier", open: "never" }],
  ],
  use: {
    baseURL: `http://localhost:${PORT}`,
    extraHTTPHeaders: {
      // Acteur par defaut : avocat Alpha (tenant_e2e_1)
      "x-e2e-user": Buffer.from(
        JSON.stringify({ userId: "user_lawyer_e2e" })
      ).toString("base64"),
    },
    trace: "off",
    video: "off",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Jamais de reutilisation : un autre serveur pourrait tourner sur ce port.
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      E2E_AUTH_BYPASS: "1",
      DATABASE_URL: E2E_DATABASE_URL,
    },
  },
});
