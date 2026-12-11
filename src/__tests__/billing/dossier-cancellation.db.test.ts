/**
 * Test d'integration sur base reelle : annulation d'un dossier, credit et anonymisation (cancelDossier).
 *
 * Reel : PostgreSQL (RLS, triggers de la migration 20261210120000), cancelDossier, billDossierUsage.
 * Le code teste se connecte avec un role LOGIN sans BYPASSRLS (comme memolib_app) : la RLS s'applique.
 * Simule : Stripe (faux client) et le logger.
 *
 * Ne tourne que si MEMOLIB_LEDGER_TEST_URL passe la garde (hote local, base finissant par _test/_e2e/_scratch,
 * aucun parametre). N'utilise jamais DATABASE_URL. La base doit etre jetable (le journal est en ajout seul).
 *
 *   $env:MEMOLIB_LEDGER_TEST_URL = "postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e"
 *   npx vitest run src/__tests__/billing/dossier-cancellation.db.test.ts
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_cancellation_test';
  return { meterEvents: [] as Array<{ identifier: string }> };
});

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('stripe', () => {
  class FakeStripe {
    billing = {
      meterEvents: {
        create: async (params: { identifier: string }) => {
          state.meterEvents.push({ identifier: params.identifier });
          return { identifier: params.identifier };
        },
      },
    };
  }
  return { default: FakeStripe };
});

// Meme garde que src/__tests__/integration/billing-ledger.db.test.ts (dupliquee : importer ce fichier
// enregistrerait ses tests une seconde fois).
function isSafeUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  return (
    (parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:') &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
    parsed.search === '' &&
    /^[a-z0-9_]*(_test|_e2e|_scratch)$/i.test(dbName)
  );
}

const adminUrl = process.env.MEMOLIB_LEDGER_TEST_URL ?? '';
const DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!isSafeUrl(adminUrl))('cancelDossier (PostgreSQL reel)', () => {
  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  const run = randomUUID().slice(0, 8);
  const planId = `plan-cx-${run}`;
  const appRole = `cx_app_${run}`;
  const appPassword = randomUUID();
  const tenantIds: string[] = [];
  const now = new Date('2026-12-10T12:00:00.000Z');

  let tenantId = '';
  let userId = '';
  let cancelDossier: typeof import('@/lib/billing/dossier-cancellation').cancelDossier;
  let billDossierUsage: typeof import('@/lib/billing/usage-billing-safe').billDossierUsage;

  async function newTenant(): Promise<string> {
    const id = `t-cx-${randomUUID().slice(0, 12)}`;
    await admin.tenant.create({
      data: { id, name: id, subdomain: id, planId, stripeCustomerId: `cus_${id}`, updatedAt: new Date() },
    });
    tenantIds.push(id);
    return id;
  }

  async function createUser(forTenant: string): Promise<string> {
    const id = `u-${randomUUID().slice(0, 12)}`;
    await admin.$executeRaw`
      INSERT INTO "User" ("id", "email", "name", "password", "role", "tenantId", "updatedAt")
      VALUES (${id}, ${`${id}@cx.test`}, 'Avocat', 'x', 'AVOCAT', ${forTenant}, NOW())`;
    return id;
  }

  async function createClient(forTenant: string, label: string): Promise<string> {
    const id = `c-${label}-${run}`;
    await admin.$executeRaw`
      INSERT INTO "Client" ("id", "tenantId", "firstName", "lastName", "email", "phone", "address", "passportNumber",
                            "updatedAt")
      VALUES (${id}, ${forTenant}, 'Jean', 'Dupont', ${`${label}-${run}@cx.test`}, '0600000000', '1 rue X',
              'P1234567', NOW())`;
    return id;
  }

  async function createDossier(opts: {
    tenant: string;
    clientId: string;
    label: string;
    billedAt?: Date | null;
    completed?: boolean;
  }): Promise<string> {
    const id = `d-${opts.label}-${run}`;
    await admin.$executeRaw`
      INSERT INTO "Dossier" ("id", "tenantId", "numero", "clientId", "typeDossier", "statut", "objet",
                             "clientNom", "clientPrenom", "clientAdresse", "recitClient", "description", "notes",
                             "clientCompletedAt", "billedAt", "updatedAt")
      VALUES (${id}, ${opts.tenant}, ${`CX-${opts.label}-${run}`}, ${opts.clientId}, 'oqtf', 'en_cours', 'Objet perso',
              'Dupont', 'Jean', '1 rue X', 'Mon recit', 'Description', 'Notes',
              ${opts.completed === false ? null : now}, ${opts.billedAt === undefined ? now : opts.billedAt}, NOW())`;
    return id;
  }

  async function createDocument(opts: {
    tenant: string;
    dossierId: string;
    label: string;
    clientId?: string;
    ocrProcessed?: boolean;
    aiAnalyzed?: boolean;
    withProof?: boolean;
  }): Promise<string> {
    const id = `doc-${opts.label}-${run}`;
    await admin.$executeRaw`
      INSERT INTO "Document" ("id", "tenantId", "dossierId", "clientId", "filename", "originalName", "mimeType",
                              "size", "storageKey", "ocrProcessed", "aiAnalyzed", "uploadedBy", "updatedAt")
      VALUES (${id}, ${opts.tenant}, ${opts.dossierId}, ${opts.clientId ?? null}, ${`${id}.pdf`}, 'piece.pdf',
              'application/pdf', 10, ${`${opts.tenant}/${id}.enc`}, ${opts.ocrProcessed ?? false},
              ${opts.aiAnalyzed ?? false}, ${userId}, NOW())`;
    if (opts.withProof) {
      await admin.$executeRaw`
        INSERT INTO "Proof" ("id", "tenantId", "type", "title", "documentId", "dossierId", "proofDate", "capturedBy",
                             "updatedAt")
        VALUES (${randomUUID()}, ${opts.tenant}, 'DOCUMENT_RECEPTION'::"ProofType", 'Preuve', ${id},
                ${opts.dossierId}, NOW(), ${userId}, NOW())`;
    }
    return id;
  }

  const dossierRow = async (id: string) =>
    (
      await admin.$queryRaw<
        Array<{
          statut: string;
          objet: string | null;
          clientNom: string | null;
          recitClient: string | null;
          notes: string | null;
        }>
      >`SELECT "statut", "objet", "clientNom", "recitClient", "notes" FROM "Dossier" WHERE "id" = ${id}`
    )[0];

  const clientRow = async (id: string) =>
    (
      await admin.$queryRaw<
        Array<{ firstName: string; email: string; phone: string | null; passportNumber: string | null; status: string }>
      >`SELECT "firstName", "email", "phone", "passportNumber", "status" FROM "Client" WHERE "id" = ${id}`
    )[0];

  const ledgerEvents = async (dossierId: string) =>
    (
      await admin.$queryRaw<Array<{ event: string; detail: unknown }>>`
        SELECT "event", "detail" FROM "BillingLedger" WHERE "dossierId" = ${dossierId} ORDER BY "createdAt", "event"`
    ).map(r => r.event);

  const creditsFor = (dossierId: string) =>
    admin.$queryRaw<Array<{ id: string; status: string }>>`
      SELECT "id", "status" FROM "BillingCredit" WHERE "sourceDossierId" = ${dossierId}`;

  beforeAll(async () => {
    await admin.plan.create({
      data: { id: planId, name: `cx-${run}`, displayName: 'cx', priceMonthly: 0, priceYearly: 0, updatedAt: new Date() },
    });
    await admin.$executeRawUnsafe(
      `CREATE ROLE ${appRole} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${appPassword}'`
    );
    await admin.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${appRole}`);
    await admin.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appRole}`
    );
    const appUrl = new URL(adminUrl);
    appUrl.username = appRole;
    appUrl.password = appPassword;
    process.env.DATABASE_URL = appUrl.toString();
    delete process.env.SYSTEM_DATABASE_URL;

    // Import apres avoir fixe DATABASE_URL : @/lib/prisma cree son client a l'import.
    ({ cancelDossier } = await import('@/lib/billing/dossier-cancellation'));
    ({ billDossierUsage } = await import('@/lib/billing/usage-billing-safe'));
  }, 60_000);

  beforeEach(async () => {
    tenantId = await newTenant();
    userId = await createUser(tenantId);
  });

  afterAll(async () => {
    const { prisma } = await import('@/lib/prisma');
    await prisma.$disconnect();
    // Retire d'abord les documents et preuves (relations sans cascade), puis les cabinets.
    await admin.$executeRawUnsafe(
      `DELETE FROM "Proof" WHERE "tenantId" IN (${tenantIds.map(t => `'${t}'`).join(',') || "''"})`
    );
    await admin.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await admin.plan.deleteMany({ where: { id: planId } });
    await admin.$executeRawUnsafe(`DROP OWNED BY ${appRole}`).catch(() => undefined);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${appRole}`).catch(() => undefined);
    await admin.$disconnect();
  });

  it('annule un dossier facture sans contenu livre, emet un credit et anonymise dossier et client', async () => {
    const clientId = await createClient(tenantId, 'main');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'main', completed: false });

    const result = await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({
      status: 'cancelled',
      denialReason: null,
      retainedDocuments: 0,
      clientAnonymized: true,
      purgedStorageKeys: [],
    });
    expect(await dossierRow(dossierId)).toEqual({
      statut: 'ANNULE',
      objet: 'Dossier annule',
      clientNom: null,
      recitClient: null,
      notes: null,
    });
    expect(await clientRow(clientId)).toEqual({
      firstName: 'Anonyme',
      email: `anonyme-${clientId}@anonymise.invalid`,
      phone: null,
      passportNumber: null,
      status: 'anonymise',
    });
    const credits = await creditsFor(dossierId);
    expect(credits).toHaveLength(1);
    expect(credits[0].status).toBe('AVAILABLE');
    expect((result as { creditId: string }).creditId).toBe(credits[0].id);
    expect(await ledgerEvents(dossierId)).toEqual(['CREDIT_ISSUED', 'DOSSIER_CANCELLED'].sort());
  });

  it('il recoit les documents, les imprime puis annule : aucun credit (content-delivered)', async () => {
    const clientId = await createClient(tenantId, 'print');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'print' }); // facture ET complete
    await createDocument({ tenant: tenantId, dossierId, label: 'print' });

    const result = await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({ status: 'cancelled', creditId: null, denialReason: 'content-delivered' });
    expect(await creditsFor(dossierId)).toHaveLength(0);
    expect(await ledgerEvents(dossierId)).toEqual(['CREDIT_DENIED', 'DOSSIER_CANCELLED']);
    // L'annulation reste possible et efface les donnees personnelles, mais le dossier reste facture.
    expect((await dossierRow(dossierId)).statut).toBe('ANNULE');
    expect(result).toMatchObject({ purgedStorageKeys: [`${tenantId}/doc-print-${run}.enc`] });
  });

  it('un formulaire soumis par le client suffit a refuser le credit, meme sans document', async () => {
    const clientId = await createClient(tenantId, 'formonly');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'formonly' });

    expect(await cancelDossier({ dossierId, tenantId, actorUserId: userId, now })).toMatchObject({
      creditId: null,
      denialReason: 'content-delivered',
    });
  });

  it('un seul document present suffit a refuser le credit, meme sans formulaire soumis', async () => {
    const clientId = await createClient(tenantId, 'doconly');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'doconly', completed: false });
    await createDocument({ tenant: tenantId, dossierId, label: 'doconly' });

    expect(await cancelDossier({ dossierId, tenantId, actorUserId: userId, now })).toMatchObject({
      creditId: null,
      denialReason: 'content-delivered',
    });
  });

  it('un dossier jamais facture est annule sans credit (not-billed)', async () => {
    const clientId = await createClient(tenantId, 'unbilled');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'unbilled', billedAt: null });

    const result = await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({ status: 'cancelled', creditId: null, denialReason: 'not-billed' });
    expect(await creditsFor(dossierId)).toHaveLength(0);
    expect(await ledgerEvents(dossierId)).toEqual(['CREDIT_DENIED', 'DOSSIER_CANCELLED']);
    expect((await dossierRow(dossierId)).statut).toBe('ANNULE');
  });

  it('delai : 14 jours exactement donnent droit au credit, 14 jours et 1 ms non', async () => {
    const onTime = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'ontime'),
      label: 'ontime',
      completed: false,
      billedAt: new Date(now.getTime() - 14 * DAY),
    });
    const late = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'late'),
      label: 'late',
      completed: false,
      billedAt: new Date(now.getTime() - 14 * DAY - 1),
    });

    expect(await cancelDossier({ dossierId: onTime, tenantId, actorUserId: userId, now })).toMatchObject({
      creditId: expect.any(String),
      denialReason: null,
    });
    expect(await cancelDossier({ dossierId: late, tenantId, actorUserId: userId, now })).toMatchObject({
      creditId: null,
      denialReason: 'window-expired',
    });
  });

  it('un document rattache a une preuve est conserve, et le client n\'est pas anonymise', async () => {
    const clientId = await createClient(tenantId, 'proof');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'proof' });
    await createDocument({ tenant: tenantId, dossierId, label: 'free' });
    await createDocument({ tenant: tenantId, dossierId, label: 'proved', clientId, withProof: true });

    const result = await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({
      status: 'cancelled',
      retainedDocuments: 1,
      clientAnonymized: false,
      purgedStorageKeys: [`${tenantId}/doc-free-${run}.enc`],
    });
    expect((await clientRow(clientId)).firstName).toBe('Jean');
  });

  it('un client qui a un autre dossier n\'est pas anonymise (les donnees du dossier annule le sont)', async () => {
    const clientId = await createClient(tenantId, 'shared');
    const cancelled = await createDossier({ tenant: tenantId, clientId, label: 'shared1' });
    await createDossier({ tenant: tenantId, clientId, label: 'shared2' });

    const result = await cancelDossier({ dossierId: cancelled, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({ status: 'cancelled', clientAnonymized: false });
    expect((await clientRow(clientId)).firstName).toBe('Jean');
    expect((await dossierRow(cancelled)).clientNom).toBeNull();
  });

  it('un client qui a une facture n\'est pas anonymise', async () => {
    const clientId = await createClient(tenantId, 'invoice');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'invoice' });
    await admin.$executeRaw`
      INSERT INTO "Facture" ("id", "tenantId", "clientId", "numero", "montantHT", "montantTVA", "montantTTC",
                             "dateEcheance", "updatedAt")
      VALUES (${randomUUID()}, ${tenantId}, ${clientId}, ${`F-${run}`}, 100, 20, 120, NOW(), NOW())`;

    const result = await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });

    expect(result).toMatchObject({ status: 'cancelled', clientAnonymized: false });
    expect((await clientRow(clientId)).firstName).toBe('Jean');
  });

  it('une seconde annulation ne cree ni credit ni ligne de journal supplementaire', async () => {
    const dossierId = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'twice'),
      label: 'twice',
      completed: false,
    });

    await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });
    await expect(cancelDossier({ dossierId, tenantId, actorUserId: userId, now })).resolves.toEqual({
      status: 'already-cancelled',
    });

    expect(await creditsFor(dossierId)).toHaveLength(1);
    expect(await ledgerEvents(dossierId)).toHaveLength(2);
  });

  it('un statut remis a en_cours apres annulation ne permet pas un second credit', async () => {
    const dossierId = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'reopen'),
      label: 'reopen',
      completed: false,
    });
    await cancelDossier({ dossierId, tenantId, actorUserId: userId, now });
    await admin.$executeRaw`UPDATE "Dossier" SET "statut" = 'en_cours' WHERE "id" = ${dossierId}`;

    await expect(cancelDossier({ dossierId, tenantId, actorUserId: userId, now })).resolves.toEqual({
      status: 'already-cancelled',
    });
    expect(await creditsFor(dossierId)).toHaveLength(1);
  });

  it('deux annulations simultanees du meme dossier emettent un seul credit', async () => {
    const dossierId = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'race'),
      label: 'race',
      completed: false,
    });

    const results = await Promise.all([
      cancelDossier({ dossierId, tenantId, actorUserId: userId, now }),
      cancelDossier({ dossierId, tenantId, actorUserId: userId, now }),
    ]);

    expect(results.map(r => r.status).sort()).toEqual(['already-cancelled', 'cancelled']);
    expect(await creditsFor(dossierId)).toHaveLength(1);
  });

  it('un autre cabinet ne peut pas annuler le dossier (not-found, rien ne change)', async () => {
    const clientId = await createClient(tenantId, 'foreign');
    const dossierId = await createDossier({ tenant: tenantId, clientId, label: 'foreign' });
    const otherTenant = await newTenant();

    await expect(cancelDossier({ dossierId, tenantId: otherTenant, actorUserId: userId, now })).resolves.toEqual({
      status: 'not-found',
    });

    expect((await dossierRow(dossierId)).statut).toBe('en_cours');
    expect(await ledgerEvents(dossierId)).toHaveLength(0);
  });

  it('de bout en bout : le credit emis couvre le dossier suivant sans evenement Stripe', async () => {
    const first = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'e2e1'),
      label: 'e2e1',
      completed: false,
    });
    const second = await createDossier({
      tenant: tenantId,
      clientId: await createClient(tenantId, 'e2e2'),
      label: 'e2e2',
      billedAt: null,
    });

    await cancelDossier({ dossierId: first, tenantId, actorUserId: userId, now });
    await expect(billDossierUsage(second, tenantId)).resolves.toBe('credit-consumed');

    expect(state.meterEvents.filter(e => e.identifier === `dossier-${second}`)).toHaveLength(0);
    expect((await creditsFor(first))[0].status).toBe('CONSUMED');
    expect(await ledgerEvents(second)).toEqual(['CREDIT_CONSUMED']);
  });
});
