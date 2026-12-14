/**
 * Test d'integration sur base reelle : POST /api/clients (bouton « Creer le client »).
 *
 * Reel : route POST /api/clients, validation Zod, PostgreSQL (RLS), contexte de cabinet.
 * Le code teste se connecte avec un role LOGIN sans BYPASSRLS (comme memolib_app) : la RLS s'applique.
 * Simule : session (getServerSessionCompat), cache et logger.
 *
 * Ne tourne que si MEMOLIB_LEDGER_TEST_URL passe la garde (hote local, base finissant par _test/_e2e/_scratch,
 * aucun parametre). N'utilise jamais DATABASE_URL. La base doit etre jetable.
 *
 * Note : l'historique de migrations ne cree pas Client.profession ni Client.situationFamiliale (voir
 * docs/ops/INVENTAIRE-FACTURATION-DOSSIER.md, section 7). Prisma les lit au retour de create() : le test les
 * ajoute a la base jetable (ADD COLUMN IF NOT EXISTS), faute de quoi toute creation de client echouerait.
 *
 *   $env:MEMOLIB_LEDGER_TEST_URL = "postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e"
 *   npx vitest run src/__tests__/api/clients-create.db.test.ts
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const session = vi.hoisted(() => ({
  current: null as null | { user: { id: string; role: string; tenantId?: string } },
}));

vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: async () => session.current,
}));
vi.mock('@/lib/cache', () => ({
  cacheDelete: vi.fn(async () => undefined),
  cacheInvalidatePattern: vi.fn(async () => undefined),
  cacheThrough: vi.fn(async (_key: string, fn: () => Promise<unknown>) => fn()),
  TTL_TIERS: {},
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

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

describe.skipIf(!isSafeUrl(adminUrl))('POST /api/clients (PostgreSQL reel)', () => {
  const admin = new PrismaClient({ datasourceUrl: adminUrl });
  const run = randomUUID().slice(0, 8);
  const planId = `plan-cl-${run}`;
  const appRole = `cl_app_${run}`;
  const appPassword = randomUUID();
  const tenantIds: string[] = [];
  let tenantId = '';
  let POST: (req: Request) => Promise<Response>;

  async function newTenant(): Promise<string> {
    const id = `t-cl-${randomUUID().slice(0, 12)}`;
    await admin.tenant.create({ data: { id, name: id, subdomain: id, planId, updatedAt: new Date() } });
    tenantIds.push(id);
    return id;
  }

  function post(body: Record<string, unknown>) {
    return POST(
      new Request('http://localhost/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  }

  const asLawyer = (forTenant: string) => {
    session.current = { user: { id: `u-${run}`, role: 'AVOCAT', tenantId: forTenant } };
  };

  const clientsOf = (forTenant: string) =>
    admin.$queryRaw<Array<{ email: string; civilite: string | null }>>`
      SELECT "email", "civilite" FROM "Client" WHERE "tenantId" = ${forTenant} ORDER BY "email"`;

  beforeAll(async () => {
    await admin.$executeRawUnsafe(
      `ALTER TABLE "Client" ADD COLUMN IF NOT EXISTS "profession" TEXT, ADD COLUMN IF NOT EXISTS "situationFamiliale" TEXT`
    );
    await admin.plan.create({
      data: { id: planId, name: `cl-${run}`, displayName: 'cl', priceMonthly: 0, priceYearly: 0, updatedAt: new Date() },
    });
    await admin.$executeRawUnsafe(`CREATE ROLE ${appRole} LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${appPassword}'`);
    await admin.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${appRole}`);
    await admin.$executeRawUnsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${appRole}`);
    const appUrl = new URL(adminUrl);
    appUrl.username = appRole;
    appUrl.password = appPassword;
    process.env.DATABASE_URL = appUrl.toString();
    delete process.env.SYSTEM_DATABASE_URL;

    ({ POST } = await import('@/app/api/clients/route'));
  }, 60_000);

  beforeEach(async () => {
    tenantId = await newTenant();
    asLawyer(tenantId);
  });

  afterAll(async () => {
    const { prisma } = await import('@/lib/prisma');
    await prisma.$disconnect();
    await admin.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await admin.plan.deleteMany({ where: { id: planId } });
    await admin.$executeRawUnsafe(`DROP OWNED BY ${appRole}`).catch(() => undefined);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${appRole}`).catch(() => undefined);
    await admin.$disconnect();
  });

  it.each(['M.', 'Mme', 'Autre'])('cree un client avec la civilite %s envoyee par l\'ecran', async civilite => {
    const email = `c-${randomUUID().slice(0, 8)}@cl.test`;

    const res = await post({ civilite, firstName: 'Jean', lastName: 'Dupont', email, phone: '0600000000' });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.client.id).toEqual(expect.any(String));
    expect(await clientsOf(tenantId)).toEqual([{ email, civilite }]);
  });

  it('incremente le compteur de clients du cabinet', async () => {
    await post({ civilite: 'Mme', firstName: 'Ana', lastName: 'B', email: `cnt-${run}@cl.test` });
    const tenant = await admin.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { currentClients: true } });
    expect(tenant.currentClients).toBe(1);
  });

  it('refuse un email deja utilise dans le cabinet (409)', async () => {
    const email = `dup-${run}@cl.test`;
    expect((await post({ firstName: 'A', lastName: 'B', email })).status).toBe(200);
    expect((await post({ firstName: 'C', lastName: 'D', email })).status).toBe(409);
    expect(await clientsOf(tenantId)).toHaveLength(1);
  });

  it('refuse une civilite inconnue (400) sans rien ecrire', async () => {
    const res = await post({ civilite: 'Docteur', firstName: 'A', lastName: 'B', email: `bad-${run}@cl.test` });
    expect(res.status).toBe(400);
    expect(await clientsOf(tenantId)).toHaveLength(0);
  });

  it('ecrit dans le cabinet de la session, jamais dans un autre', async () => {
    const other = await newTenant();
    const res = await post({ tenantId: other, firstName: 'A', lastName: 'B', email: `x-${run}@cl.test` });
    expect(res.status).toBe(403);
    expect(await clientsOf(other)).toHaveLength(0);
    expect(await clientsOf(tenantId)).toHaveLength(0);
  });

  it('sans session : 401, aucune ecriture', async () => {
    session.current = null;
    const res = await post({ firstName: 'A', lastName: 'B', email: `anon-${run}@cl.test` });
    expect(res.status).toBe(401);
    expect(await clientsOf(tenantId)).toHaveLength(0);
  });
});
