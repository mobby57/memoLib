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
  // Ancien portail client (FEATURE_CLIENT_PORTAL_LEGACY)
  "/api/client/dossiers",
  "/api/client/dossiers/un-dossier",
  "/api/client/my-dossiers",
  "/api/client/my-factures",
  "/api/client/profil",
  "/api/client/profil/password",
  "/api/client/demandes",
  "/api/client/ai-usage",
  "/api/client/factures/une-facture/download",
  "/api/client/documents",
  "/api/client/documents/un-document/download",
  "/api/client/un-client/dashboard",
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

// Parcours sur invitation (AccessGrant) : ne doit jamais etre coupe avec l'ancien portail.
// Sans session, ces routes repondent 401, et surtout pas 404 FEATURE_DISABLED.
for (const path of ["/api/client/intake", "/api/client/documents/upload"]) {
  test(`${path} reste ouverte (pas FEATURE_DISABLED)`, async ({ request }) => {
    const res = await request.post(path, { data: {} });
    expect(res.status()).not.toBe(404);
    const body = await res.json().catch(() => ({}));
    expect(body.code).not.toBe("FEATURE_DISABLED");
  });
}
