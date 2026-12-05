import { test, expect } from "@playwright/test";

/**
 * Routes dont les modeles Prisma n'existent pas : elles doivent repondre 404 FEATURE_DISABLED
 * (proxy) et non plus 500. Verifie aussi la route /api/delais retiree (410).
 */
const DISABLED = [
  "/api/admin/messages",
  "/api/admin/messages/mark-read",
  "/api/client/messages",
  "/api/client/messages/mark-read",
  "/api/admin/compliance/deletions",
  "/api/admin/compliance/exports",
  "/api/admin/costs",
  "/api/admin/create-dossier-from-email",
  "/api/ai/feedback",
  "/api/forms/risks",
  "/api/forms/stats",
  "/api/forms/submissions",
  "/api/preferences",
];

for (const path of DISABLED) {
  test(`${path} est desactivee (404 FEATURE_DISABLED)`, async ({ request }) => {
    const res = await request.get(path);
    expect(res.status()).toBe(404);
    expect((await res.json()).code).toBe("FEATURE_DISABLED");
  });
}

test("/api/delais est retiree (410) et renvoie vers /api/legal-deadlines", async ({ request }) => {
  const res = await request.get("/api/delais?tenantId=tenant_e2e_2");
  expect(res.status()).toBe(410);
  expect((await res.json()).replacement).toBe("/api/legal-deadlines");
});
