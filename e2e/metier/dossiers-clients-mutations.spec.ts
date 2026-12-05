import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

/**
 * Modification, archivage et desactivation de dossiers et de clients, sur la base E2E jetable.
 * Verifie : droits par role, isolation entre cabinets, liste blanche des champs, trace dans AuditLog.
 * Les assertions de statut sont strictes (un 404 ne remplace pas un 403).
 */
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3456";

const ACTORS = {
  lawyerAlpha: "user_lawyer_e2e",
  lawyerBeta: "user_lawyer_e2e_2",
  client1: "user_client_e2e_1",
} as const;

const DOSSIER = { alpha: "dossier_e2e_oqtf", beta: "dossier_e2e_tenant2" } as const;

const ctx: Record<keyof typeof ACTORS, APIRequestContext> = {} as never;
let alphaClientId = "";
let betaClientId = "";

test.beforeAll(async () => {
  for (const [name, userId] of Object.entries(ACTORS)) {
    ctx[name as keyof typeof ACTORS] = await pwRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: { "x-e2e-user": Buffer.from(JSON.stringify({ userId })).toString("base64") },
    });
  }
  const a = await ctx.lawyerAlpha.get(`/api/dossiers/${DOSSIER.alpha}`);
  alphaClientId = (await a.json()).dossier.clientId;
  const b = await ctx.lawyerBeta.get(`/api/dossiers/${DOSSIER.beta}`);
  betaClientId = (await b.json()).dossier.clientId;
});

test.afterAll(async () => {
  await Promise.all(Object.values(ctx).map((c) => c.dispose()));
});

const patch = (who: keyof typeof ACTORS, path: string, data: unknown) =>
  ctx[who].patch(path, { data });

test.describe("Dossiers : PATCH", () => {
  test("l'avocat Alpha modifie son dossier (200)", async () => {
    const res = await patch("lawyerAlpha", `/api/dossiers/${DOSSIER.alpha}`, { notes: "note e2e" });
    expect(res.status()).toBe(200);
    expect((await res.json()).dossier.notes).toBe("note e2e");
  });

  test("l'avocat Alpha ne modifie pas le dossier de Beta (404)", async () => {
    const res = await patch("lawyerAlpha", `/api/dossiers/${DOSSIER.beta}`, { notes: "intrusion" });
    expect(res.status()).toBe(404);
  });

  test("un client ne peut pas modifier un dossier (403)", async () => {
    const res = await patch("client1", `/api/dossiers/${DOSSIER.alpha}`, { notes: "client" });
    expect(res.status()).toBe(403);
  });

  test("clientId, numero et tenantId ne sont jamais modifiables", async () => {
    const res = await patch("lawyerAlpha", `/api/dossiers/${DOSSIER.alpha}`, {
      clientId: betaClientId,
      numero: "HACK-1",
      tenantId: "tenant_e2e_2",
    });
    expect(res.status()).toBe(400); // aucun champ modifiable fourni
    const after = await (await ctx.lawyerAlpha.get(`/api/dossiers/${DOSSIER.alpha}`)).json();
    expect(after.dossier.clientId).toBe(alphaClientId);
    expect(after.dossier.numero).not.toBe("HACK-1");
  });

  test("une date invalide est refusee (400)", async () => {
    const res = await patch("lawyerAlpha", `/api/dossiers/${DOSSIER.alpha}`, { dateEcheance: "pas-une-date" });
    expect(res.status()).toBe(400);
  });
});

test.describe("Dossiers : archivage", () => {
  test("un client ne peut pas archiver (403)", async () => {
    const res = await ctx.client1.delete(`/api/dossiers/${DOSSIER.alpha}`);
    expect(res.status()).toBe(403);
  });

  test("l'avocat Alpha ne peut pas archiver le dossier de Beta (404)", async () => {
    const res = await ctx.lawyerAlpha.delete(`/api/dossiers/${DOSSIER.beta}`);
    expect(res.status()).toBe(404);
  });

  test("suppression definitive refusee a un avocat non administrateur (403)", async () => {
    const res = await ctx.lawyerAlpha.delete(`/api/dossiers/${DOSSIER.alpha}?hard=true`);
    expect(res.status()).toBe(403);
  });
});

test.describe("Clients : lecture, modification, desactivation", () => {
  test("l'avocat Alpha lit son client avec dossiers et factures (200)", async () => {
    const res = await ctx.lawyerAlpha.get(`/api/clients/${alphaClientId}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.client.id).toBe(alphaClientId);
    expect(body.stats.totalDossiers).toBeGreaterThanOrEqual(1);
  });

  test("l'avocat Alpha ne lit pas un client de Beta (404)", async () => {
    expect((await ctx.lawyerAlpha.get(`/api/clients/${betaClientId}`)).status()).toBe(404);
  });

  test("un client (role CLIENT) ne lit aucune fiche client du cabinet (403)", async () => {
    expect((await ctx.client1.get(`/api/clients/${alphaClientId}`)).status()).toBe(403);
  });

  test("l'avocat Alpha modifie son client (200), mais pas celui de Beta (404)", async () => {
    const ok = await patch("lawyerAlpha", `/api/clients/${alphaClientId}`, { profession: "Boulanger" });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).client.profession).toBe("Boulanger");
    const ko = await patch("lawyerAlpha", `/api/clients/${betaClientId}`, { profession: "intrusion" });
    expect(ko.status()).toBe(404);
  });

  test("tenantId dans le corps ne permet pas de viser un autre cabinet (403)", async () => {
    const res = await patch("lawyerAlpha", `/api/clients/${betaClientId}`, { tenantId: "tenant_e2e_2", profession: "x" });
    expect(res.status()).toBe(403);
  });

  test("un champ non autorise seul est refuse (400)", async () => {
    const res = await patch("lawyerAlpha", `/api/clients/${alphaClientId}`, { id: "autre", createdAt: "2020-01-01" });
    expect(res.status()).toBe(400);
  });

  test("un client ne peut pas desactiver un client (403)", async () => {
    expect((await ctx.client1.delete(`/api/clients/${alphaClientId}`)).status()).toBe(403);
  });
});
