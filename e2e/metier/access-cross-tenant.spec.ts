import { test, expect, request as pwRequest, type APIRequestContext } from "@playwright/test";

/**
 * Isolation des donnees (N3 cross-tenant, N4 cross-client).
 * Chaque acteur a son propre contexte HTTP avec son propre en-tete x-e2e-user
 * (bypass E2E, actif uniquement si E2E_AUTH_BYPASS=1 et NODE_ENV != production).
 * Les assertions sont strictes : un 403 ne remplace pas un 404 attendu, sinon
 * un probleme de role passerait pour une isolation reussie.
 */
const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3456";

const ACTORS = {
  lawyerAlpha: "user_lawyer_e2e",
  lawyerBeta: "user_lawyer_e2e_2",
  client1: "user_client_e2e_1",
  client2: "user_client_e2e_2",
} as const;

const DOSSIER = {
  alphaClient1: "dossier_e2e_oqtf",
  alphaClient2: "dossier_e2e_titre",
  beta: "dossier_e2e_tenant2",
} as const;

const ctx: Record<keyof typeof ACTORS, APIRequestContext> = {} as never;

test.beforeAll(async () => {
  for (const [name, userId] of Object.entries(ACTORS)) {
    ctx[name as keyof typeof ACTORS] = await pwRequest.newContext({
      baseURL: BASE_URL,
      extraHTTPHeaders: {
        "x-e2e-user": Buffer.from(JSON.stringify({ userId })).toString("base64"),
      },
    });
  }
});

test.afterAll(async () => {
  await Promise.all(Object.values(ctx).map((c) => c.dispose()));
});

test.describe("N3 - isolation entre tenants (Alpha / Beta)", () => {
  test("temoin : l'avocat Alpha lit son propre dossier (200)", async () => {
    const res = await ctx.lawyerAlpha.get(`/api/dossiers/${DOSSIER.alphaClient1}`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.dossier.id).toBe(DOSSIER.alphaClient1);
  });

  test("l'avocat Alpha ne lit pas le dossier de Beta (404)", async () => {
    const res = await ctx.lawyerAlpha.get(`/api/dossiers/${DOSSIER.beta}`);
    expect(res.status()).toBe(404);
  });

  test("temoin : l'avocat Beta lit son propre dossier (200)", async () => {
    const res = await ctx.lawyerBeta.get(`/api/dossiers/${DOSSIER.beta}`);
    expect(res.status()).toBe(200);
  });

  test("l'avocat Beta ne lit pas les dossiers d'Alpha (404)", async () => {
    const res = await ctx.lawyerBeta.get(`/api/dossiers/${DOSSIER.alphaClient1}`);
    expect(res.status()).toBe(404);
  });
});

test.describe("N4 - isolation entre clients (meme tenant Alpha)", () => {
  const checklist = (id: string) => `/api/client/dossiers/${id}/checklist`;

  test("temoin : le client 1 lit la checklist de son dossier (200)", async () => {
    const res = await ctx.client1.get(checklist(DOSSIER.alphaClient1));
    expect(res.status()).toBe(200);
  });

  test("le client 1 ne lit pas le dossier du client 2 (404)", async () => {
    const res = await ctx.client1.get(checklist(DOSSIER.alphaClient2));
    expect(res.status()).toBe(404);
  });

  test("le client 2 ne lit pas le dossier du client 1 (404)", async () => {
    const res = await ctx.client2.get(checklist(DOSSIER.alphaClient1));
    expect(res.status()).toBe(404);
  });

  test("un client ne liste pas les documents du dossier d'un autre client (404)", async () => {
    const res = await ctx.client1.get(
      `/api/documents/upload?dossierId=${DOSSIER.alphaClient2}`
    );
    expect(res.status()).toBe(404);
  });

  test("un client ne peut pas déposer un document dans le dossier d'un autre client (404)", async () => {
    const res = await ctx.client1.post("/api/documents/upload", {
      multipart: {
        dossierId: DOSSIER.alphaClient2,
        file: {
          name: "cross-client-probe.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("isolated test payload"),
        },
      },
    });
    expect(res.status()).toBe(404);
  });

  test("un avocat Alpha ne peut pas déposer un document dans le dossier de Beta (404)", async () => {
    const res = await ctx.lawyerAlpha.post("/api/documents/upload", {
      multipart: {
        dossierId: DOSSIER.beta,
        file: {
          name: "cross-tenant-probe.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("isolated test payload"),
        },
      },
    });
    expect(res.status()).toBe(404);
  });

  test("un utilisateur sans clientId (avocat) ne lit pas un dossier via la route client", async () => {
    // Cible le filtre `clientId: user.clientId || undefined` : sans clientId,
    // la condition disparait. Attendu : refus (401/403/404), jamais 200.
    const res = await ctx.lawyerAlpha.get(checklist(DOSSIER.alphaClient1));
    expect([401, 403, 404]).toContain(res.status());
  });
});
