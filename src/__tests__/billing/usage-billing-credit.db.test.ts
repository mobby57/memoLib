/**
 * Test d'integration sur base reelle : consommation d'un credit par billDossierUsage.
 *
 * Reel : PostgreSQL (RLS, triggers de la migration 20261210120000), billDossierUsage.
 * Le code teste se connecte avec un role LOGIN sans BYPASSRLS (comme memolib_app), donc la RLS s'applique.
 * Simule : Stripe (faux client qui reproduit le rejet des identifiants deja utilises) et le logger.
 *
 * Ne tourne que si MEMOLIB_LEDGER_TEST_URL passe la garde (hote local, base finissant par _test/_e2e/_scratch,
 * aucun parametre). N'utilise jamais DATABASE_URL. La base doit etre jetable (le journal est en ajout seul).
 *
 *   $env:MEMOLIB_LEDGER_TEST_URL = "postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e"
 *   npx vitest run src/__tests__/billing/usage-billing-credit.db.test.ts
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_credit_test';
  return {
    meterEvents: [] as Array<{ identifier: string }>,
    seenIdentifiers: new Set<string>(),
    failNext: 0,
  };
});

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('stripe', () => {
  class FakeStripe {
    billing = {
      meterEvents: {
        create: async (params: { identifier: string }) => {
          if (state.failNext > 0) {
            state.failNext -= 1;
            throw new Error('Simulated Stripe outage');
          }
          if (state.seenIdentifiers.has(params.identifier)) {
            throw new Error(`An event already exists with identifier ${params.identifier}.`);
          }
          state.seenIdentifiers.add(params.identifier);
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

describe.skipIf(!isSafeUrl(adminUrl))('billDossierUsage : consommation des credits (PostgreSQL reel)', () => {
  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  const run = randomUUID().slice(0, 8);
  const planId = `plan-bc-${run}`;
  let tenantA = '';
  let tenantB = '';
  const tenantIds: string[] = [];

  /** Un cabinet neuf par test : les credits laisses disponibles ne polluent pas les tests suivants. */
  async function newTenant(): Promise<string> {
    const id = `t-bc-${randomUUID().slice(0, 12)}`;
    await admin.tenant.create({
      data: {
        id,
        name: `Cabinet ${id}`,
        subdomain: id,
        planId,
        stripeCustomerId: `cus_${id}`,
        updatedAt: new Date(),
      },
    });
    tenantIds.push(id);
    return id;
  }
  const appRole = `bc_app_${run}`;
  const appPassword = randomUUID();

  let billDossierUsage: typeof import('@/lib/billing/usage-billing-safe').billDossierUsage;

  /**
   * Cree un dossier complete par le client, pret a etre facture. SQL direct : l'historique de migrations ne
   * reproduit pas tout le schema Prisma (ex. Client.situationFamiliale absente), donc admin.client.create()
   * echouerait sur une base migree par `prisma migrate deploy`.
   */
  async function createReadyDossier(tenantId: string, label: string, completed = true) {
    const dossierId = `d-${label}-${run}`;
    const clientId = `c-${label}-${run}`;
    await admin.$executeRaw`
      INSERT INTO "Client" ("id", "tenantId", "firstName", "lastName", "email", "updatedAt")
      VALUES (${clientId}, ${tenantId}, 'Test', ${label}, ${`${label}-${run}@credit.test`}, NOW())`;
    await admin.$executeRaw`
      INSERT INTO "Dossier" ("id", "tenantId", "numero", "clientId", "typeDossier", "clientCompletedAt", "updatedAt")
      VALUES (${dossierId}, ${tenantId}, ${`BC-${label}-${run}`}, ${clientId}, 'oqtf',
              ${completed ? new Date() : null}, NOW())`;
    return dossierId;
  }

  async function createCredit(tenantId: string, label: string) {
    const id = randomUUID();
    await admin.$executeRaw`
      INSERT INTO "BillingCredit" ("id", "tenantId", "sourceDossierId")
      VALUES (${id}, ${tenantId}, ${`src-${label}-${run}`})`;
    return id;
  }

  const readCredit = async (id: string) =>
    (
      await admin.$queryRaw<Array<{ status: string; consumedByDossierId: string | null }>>`
        SELECT "status", "consumedByDossierId" FROM "BillingCredit" WHERE "id" = ${id}`
    )[0];

  const ledgerFor = (dossierId: string) =>
    admin.$queryRaw<Array<{ event: string; creditId: string | null }>>`
      SELECT "event", "creditId" FROM "BillingLedger" WHERE "dossierId" = ${dossierId} ORDER BY "createdAt"`;

  const billedAt = async (dossierId: string) =>
    (await admin.dossier.findUniqueOrThrow({ where: { id: dossierId }, select: { billedAt: true } })).billedAt;

  const eventsFor = (dossierId: string) =>
    state.meterEvents.filter(e => e.identifier === `dossier-${dossierId}`);

  beforeAll(async () => {
    await admin.plan.create({
      data: {
        id: planId,
        name: `bc-${run}`,
        displayName: 'Billing credit test',
        priceMonthly: 0,
        priceYearly: 0,
        updatedAt: new Date(),
      },
    });

    // Role applicatif LOGIN sans BYPASSRLS : le code teste est soumis a la RLS.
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
    ({ billDossierUsage } = await import('@/lib/billing/usage-billing-safe'));
  }, 60_000);

  afterAll(async () => {
    const { prisma } = await import('@/lib/prisma');
    await prisma.$disconnect();
    await admin.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await admin.plan.deleteMany({ where: { id: planId } });
    await admin.$executeRawUnsafe(`DROP OWNED BY ${appRole}`).catch(() => undefined);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${appRole}`).catch(() => undefined);
    await admin.$disconnect();
  });

  beforeEach(async () => {
    tenantA = await newTenant();
    tenantB = await newTenant();
  });

  it('sans credit : facture via Stripe et ecrit BILLED dans le journal', async () => {
    const dossierId = await createReadyDossier(tenantA, 'nocredit');

    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('billed');

    expect(eventsFor(dossierId)).toHaveLength(1);
    expect(await billedAt(dossierId)).not.toBeNull();
    expect(await ledgerFor(dossierId)).toEqual([{ event: 'BILLED', creditId: null }]);
  });

  it('avec un credit : le consomme, n\'envoie rien a Stripe, ecrit CREDIT_CONSUMED', async () => {
    const creditId = await createCredit(tenantA, 'one');
    const dossierId = await createReadyDossier(tenantA, 'withcredit');

    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('credit-consumed');

    expect(eventsFor(dossierId)).toHaveLength(0);
    expect(await billedAt(dossierId)).not.toBeNull();
    expect(await readCredit(creditId)).toEqual({ status: 'CONSUMED', consumedByDossierId: dossierId });
    expect(await ledgerFor(dossierId)).toEqual([{ event: 'CREDIT_CONSUMED', creditId }]);
  });

  it('un credit ne sert qu\'une fois : le dossier suivant est facture', async () => {
    const creditId = await createCredit(tenantA, 'once');
    const first = await createReadyDossier(tenantA, 'once1');
    const second = await createReadyDossier(tenantA, 'once2');

    await expect(billDossierUsage(first, tenantA)).resolves.toBe('credit-consumed');
    await expect(billDossierUsage(second, tenantA)).resolves.toBe('billed');

    expect((await readCredit(creditId)).consumedByDossierId).toBe(first);
    expect(eventsFor(first)).toHaveLength(0);
    expect(eventsFor(second)).toHaveLength(1);
  });

  it('en concurrence, un seul credit couvre un seul dossier', async () => {
    const creditId = await createCredit(tenantA, 'race');
    const dossiers = await Promise.all(
      ['race1', 'race2', 'race3'].map(label => createReadyDossier(tenantA, label))
    );

    const results = await Promise.all(dossiers.map(id => billDossierUsage(id, tenantA)));

    expect(results.filter(r => r === 'credit-consumed')).toHaveLength(1);
    expect(results.filter(r => r === 'billed')).toHaveLength(2);
    expect((await readCredit(creditId)).status).toBe('CONSUMED');
    const events = dossiers.reduce((n, id) => n + eventsFor(id).length, 0);
    expect(events).toBe(2);
  });

  it('un rejeu sur le meme dossier ne consomme pas de second credit', async () => {
    const first = await createCredit(tenantA, 'replay1');
    const second = await createCredit(tenantA, 'replay2');
    const dossierId = await createReadyDossier(tenantA, 'replay');

    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('credit-consumed');
    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('already-billed');

    const statuses = [await readCredit(first), await readCredit(second)].map(c => c.status).sort();
    expect(statuses).toEqual(['AVAILABLE', 'CONSUMED']);
    expect(await ledgerFor(dossierId)).toHaveLength(1);
  });

  it('le credit d\'un autre cabinet n\'est jamais consomme', async () => {
    const foreignCredit = await createCredit(tenantB, 'foreign');
    const dossierId = await createReadyDossier(tenantA, 'isolation');

    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('billed');

    expect((await readCredit(foreignCredit)).status).toBe('AVAILABLE');
    expect(eventsFor(dossierId)).toHaveLength(1);
  });

  it('un dossier non complete par le client ne consomme aucun credit', async () => {
    const creditId = await createCredit(tenantA, 'notready');
    const dossierId = await createReadyDossier(tenantA, 'notready', false);

    await expect(billDossierUsage(dossierId, tenantA)).resolves.toBe('not-ready');

    expect((await readCredit(creditId)).status).toBe('AVAILABLE');
    expect(await billedAt(dossierId)).toBeNull();
    expect(await ledgerFor(dossierId)).toHaveLength(0);
  });

  it('un echec Stripe libere la reservation, ne touche pas aux credits et n\'ecrit rien', async () => {
    const dossierId = await createReadyDossier(tenantB, 'outage');
    state.failNext = 1;

    await expect(billDossierUsage(dossierId, tenantB)).rejects.toThrow('Simulated Stripe outage');

    expect(await billedAt(dossierId)).toBeNull();
    expect(await ledgerFor(dossierId)).toHaveLength(0);
    await expect(billDossierUsage(dossierId, tenantB)).resolves.toBe('billed');
  });

  it('Stripe connait deja l\'evenement (reponse perdue) : garde billedAt et n\'ecrit pas BILLED', async () => {
    const dossierId = await createReadyDossier(tenantB, 'dup');
    state.seenIdentifiers.add(`dossier-${dossierId}`);

    await expect(billDossierUsage(dossierId, tenantB)).resolves.toBe('already-billed');

    expect(await billedAt(dossierId)).not.toBeNull();
    expect(await ledgerFor(dossierId)).toHaveLength(0);
  });
});
