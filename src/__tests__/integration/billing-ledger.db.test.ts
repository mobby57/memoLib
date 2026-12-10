/**
 * Test d'integration sur base reelle : BillingCredit et BillingLedger (migration 20261210120000).
 *
 * Verifie dans PostgreSQL : isolation par cabinet (RLS), journal en ajout seul, transitions des credits,
 * contraintes d'unicite et de coherence.
 *
 * Ce test ne tourne QUE si MEMOLIB_LEDGER_TEST_URL est defini et passe la garde ci-dessous. Il n'utilise
 * jamais DATABASE_URL. Il cree des roles, un plan, des cabinets, et laisse des lignes irreversibles dans
 * le journal (ajout seul) : la base doit etre jetable.
 * Prerequis : base migree par `prisma migrate deploy`, connexion avec un superutilisateur.
 *
 * Exemple (base Docker jetable) :
 *   $env:MEMOLIB_LEDGER_TEST_URL = "postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e"
 *   npx vitest run src/__tests__/integration/billing-ledger.db.test.ts
 */
import { randomUUID } from 'node:crypto';
import { PrismaClient, type Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Garde de securite : hote strictement local, nom de base se terminant par _test, _e2e ou _scratch,
 * aucun parametre de requete (pas de `host=` detourne).
 */
export function isSafeLedgerTestUrl(raw: string): boolean {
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

const url = process.env.MEMOLIB_LEDGER_TEST_URL ?? '';

describe('garde de securite du test', () => {
  it.each([
    ['postgresql://postgres:postgres@127.0.0.1:55432/memolib_e2e', true],
    ['postgresql://u:p@localhost:5432/memolib_ledger_test', true],
    ['postgresql://u:p@prod.example.com:5432/prod?a=@localhost/test', false],
    ['postgresql://u:p@prod.example.com:5432/memolib_e2e', false],
    ['postgresql://u:p@127.0.0.1:5432/contest_prod', false],
    ['postgresql://u:p@127.0.0.1:5432/memolib_e2e?host=prod.example.com', false],
    ['postgresql://u:p@127.0.0.1:5432/memolib', false],
    ['pas une url', false],
  ])('%s -> %s', (candidate, expected) => {
    expect(isSafeLedgerTestUrl(candidate)).toBe(expected);
  });
});

describe.skipIf(!isSafeLedgerTestUrl(url))('BillingCredit et BillingLedger (PostgreSQL reel)', () => {
  const db = new PrismaClient({ datasourceUrl: url });
  const run = randomUUID().slice(0, 8);
  const planId = `plan-ledger-${run}`;
  const tenantA = `t-ledger-a-${run}`;
  const tenantB = `t-ledger-b-${run}`;
  const tenantC = `t-ledger-c-${run}`;
  const appRole = `ledger_app_${run}`; // NOBYPASSRLS, comme memolib_app
  const systemRole = `ledger_sys_${run}`; // BYPASSRLS non superutilisateur, comme memolib_system

  const RLS_VIOLATION = /new row violates row-level security policy/i;
  const LEDGER_APPEND_ONLY = /BillingLedger est en ajout seul/;

  /** Execute `fn` sous un role non superutilisateur, avec ou sans contexte de cabinet. */
  async function asRole<T>(
    role: string,
    tenantId: string | null,
    fn: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    return db.$transaction(async tx => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE ${role}`);
      if (tenantId) await tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, true)`;
      return fn(tx);
    });
  }
  const asApp = <T>(tenantId: string | null, fn: (tx: Prisma.TransactionClient) => Promise<T>) =>
    asRole(appRole, tenantId, fn);

  function insertLedger(tx: Prisma.TransactionClient, tenantId: string, event = 'BILLED', dossierId?: string) {
    return tx.$executeRaw`
      INSERT INTO "BillingLedger" ("id", "tenantId", "event", "dossierId")
      VALUES (${randomUUID()}, ${tenantId}, ${event}, ${dossierId ?? null})`;
  }

  function insertCredit(
    tx: Prisma.TransactionClient,
    tenantId: string,
    sourceDossierId: string,
    consumedBy?: string
  ) {
    const status = consumedBy ? 'CONSUMED' : 'AVAILABLE';
    return tx.$executeRaw`
      INSERT INTO "BillingCredit" ("id", "tenantId", "sourceDossierId", "status", "consumedByDossierId", "consumedAt")
      VALUES (${randomUUID()}, ${tenantId}, ${sourceDossierId}, ${status}, ${consumedBy ?? null},
              ${consumedBy ? new Date() : null})`;
  }

  const countLedger = (tx: Prisma.TransactionClient, dossierId: string) =>
    tx.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM "BillingLedger" WHERE "dossierId" = ${dossierId}`.then(r => Number(r[0].n));

  beforeAll(async () => {
    await db.plan.create({
      data: {
        id: planId,
        name: `ledger-${run}`,
        displayName: 'Ledger test',
        priceMonthly: 0,
        priceYearly: 0,
        updatedAt: new Date(),
      },
    });
    for (const id of [tenantA, tenantB, tenantC]) {
      await db.tenant.create({
        data: { id, name: `Cabinet ${id}`, subdomain: id, planId, updatedAt: new Date() },
      });
    }
    await db.$executeRawUnsafe(`CREATE ROLE ${appRole} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    await db.$executeRawUnsafe(`CREATE ROLE ${systemRole} NOLOGIN NOSUPERUSER BYPASSRLS`);
    for (const role of [appRole, systemRole]) {
      await db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${role}`);
      // Pire cas : tous les droits d'ecriture, pour prouver que la RLS et les triggers suffisent.
      await db.$executeRawUnsafe(
        `GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON "BillingCredit", "BillingLedger" TO ${role}`
      );
    }
    await db.$executeRawUnsafe(`GRANT SELECT ON "Tenant" TO ${appRole}, ${systemRole}`);
  });

  afterAll(async () => {
    // Les credits partent avec le cabinet (cascade). Les lignes du journal restent (ajout seul).
    await db.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB, tenantC] } } });
    await db.plan.deleteMany({ where: { id: planId } });
    for (const role of [appRole, systemRole]) {
      await db.$executeRawUnsafe(`DROP OWNED BY ${role}`).catch(() => undefined);
      await db.$executeRawUnsafe(`DROP ROLE IF EXISTS ${role}`).catch(() => undefined);
    }
    await db.$disconnect();
  });

  describe('BillingLedger : isolation par cabinet', () => {
    it('un cabinet insere et relit ses propres lignes', async () => {
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', `d-own-${run}`));
      expect(await asApp(tenantA, tx => countLedger(tx, `d-own-${run}`))).toBe(1);
    });

    it('un autre cabinet ne voit pas ces lignes alors que leur proprietaire les voit', async () => {
      const dossierId = `d-hidden-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      expect(await asApp(tenantA, tx => countLedger(tx, dossierId))).toBe(1);
      expect(await asApp(tenantB, tx => countLedger(tx, dossierId))).toBe(0);
    });

    it('sans contexte de cabinet : aucune lecture et insertion refusee', async () => {
      const dossierId = `d-nocontext-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      expect(await asApp(tenantA, tx => countLedger(tx, dossierId))).toBe(1);
      expect(await asApp(null, tx => countLedger(tx, dossierId))).toBe(0);
      await expect(asApp(null, tx => insertLedger(tx, tenantA))).rejects.toThrow(RLS_VIOLATION);
    });

    it('insertion refusee pour le compte d\'un autre cabinet', async () => {
      await expect(asApp(tenantA, tx => insertLedger(tx, tenantB))).rejects.toThrow(RLS_VIOLATION);
    });

    it('refuse un evenement inconnu (contrainte BillingLedger_event_check)', async () => {
      await expect(asApp(tenantA, tx => insertLedger(tx, tenantA, 'INCONNU'))).rejects.toThrow(
        /BillingLedger_event_check/
      );
    });
  });

  describe('BillingLedger : ajout seul', () => {
    it('le role applicatif ne peut pas modifier une ligne (aucune politique UPDATE)', async () => {
      const dossierId = `d-update-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      const changed = await asApp(
        tenantA,
        tx => tx.$executeRaw`UPDATE "BillingLedger" SET "event" = 'RECONCILED' WHERE "dossierId" = ${dossierId}`
      );
      expect(changed).toBe(0);
      const [row] = await asApp(
        tenantA,
        tx => tx.$queryRaw<Array<{ event: string }>>`SELECT "event" FROM "BillingLedger" WHERE "dossierId" = ${dossierId}`
      );
      expect(row.event).toBe('BILLED');
    });

    it('le role applicatif ne peut pas supprimer une ligne (aucune politique DELETE)', async () => {
      const dossierId = `d-delete-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      const removed = await asApp(
        tenantA,
        tx => tx.$executeRaw`DELETE FROM "BillingLedger" WHERE "dossierId" = ${dossierId}`
      );
      expect(removed).toBe(0);
      expect(await asApp(tenantA, tx => countLedger(tx, dossierId))).toBe(1);
    });

    it('un role BYPASSRLS non superutilisateur est bloque par le trigger (UPDATE, DELETE, TRUNCATE)', async () => {
      const dossierId = `d-system-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      await expect(
        asRole(systemRole, null, tx =>
          tx.$executeRaw`UPDATE "BillingLedger" SET "event" = 'RECONCILED' WHERE "dossierId" = ${dossierId}`)
      ).rejects.toThrow(LEDGER_APPEND_ONLY);
      await expect(
        asRole(systemRole, null, tx =>
          tx.$executeRaw`DELETE FROM "BillingLedger" WHERE "dossierId" = ${dossierId}`)
      ).rejects.toThrow(LEDGER_APPEND_ONLY);
      await expect(
        asRole(systemRole, null, tx => tx.$executeRawUnsafe(`TRUNCATE "BillingLedger"`))
      ).rejects.toThrow(LEDGER_APPEND_ONLY);
    });

    it('le superutilisateur ne peut ni modifier, ni supprimer, ni vider la table', async () => {
      const dossierId = `d-owner-${run}`;
      await asApp(tenantA, tx => insertLedger(tx, tenantA, 'BILLED', dossierId));
      await expect(
        db.$executeRaw`UPDATE "BillingLedger" SET "event" = 'RECONCILED' WHERE "dossierId" = ${dossierId}`
      ).rejects.toThrow(LEDGER_APPEND_ONLY);
      await expect(
        db.$executeRaw`DELETE FROM "BillingLedger" WHERE "dossierId" = ${dossierId}`
      ).rejects.toThrow(LEDGER_APPEND_ONLY);
      await expect(db.$executeRawUnsafe(`TRUNCATE "BillingLedger"`)).rejects.toThrow(LEDGER_APPEND_ONLY);
    });
  });

  describe('BillingCredit : contraintes', () => {
    it('un seul credit par dossier d\'origine', async () => {
      const source = `d-src-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      // Prisma ne renvoie que le code SQLSTATE pour les violations d'unicite (23505). Les deux credits ci-dessus
      // sont disponibles (consumedByDossierId NULL) : seul l'index sur sourceDossierId peut etre en cause.
      await expect(asApp(tenantA, tx => insertCredit(tx, tenantA, source))).rejects.toThrow(/23505/);
    });

    it('un dossier ne consomme qu\'un seul credit', async () => {
      const consumer = `d-consumer-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, `d-src-c1-${run}`, consumer));
      // Les deux sources sont distinctes : seul l'index sur consumedByDossierId peut etre en cause.
      await expect(
        asApp(tenantA, tx => insertCredit(tx, tenantA, `d-src-c2-${run}`, consumer))
      ).rejects.toThrow(/23505/);
    });

    it('plusieurs credits disponibles coexistent (NULL non compares)', async () => {
      await asApp(tenantA, tx => insertCredit(tx, tenantA, `d-src-n1-${run}`));
      await asApp(tenantA, tx => insertCredit(tx, tenantA, `d-src-n2-${run}`));
      const [{ n }] = await asApp(
        tenantA,
        tx => tx.$queryRaw<Array<{ n: bigint }>>`
          SELECT COUNT(*) AS n FROM "BillingCredit" WHERE "sourceDossierId" LIKE ${`d-src-n_-${run}`}`
      );
      expect(Number(n)).toBe(2);
    });

    it('refuse un statut CONSUMED sans dossier ni date (BillingCredit_consumption_check)', async () => {
      await expect(
        asApp(
          tenantA,
          tx => tx.$executeRaw`
            INSERT INTO "BillingCredit" ("id", "tenantId", "sourceDossierId", "status")
            VALUES (${randomUUID()}, ${tenantA}, ${`d-src-bad-${run}`}, 'CONSUMED')`
        )
      ).rejects.toThrow(/BillingCredit_consumption_check/);
    });

    it('refuse un statut inconnu (BillingCredit_status_check)', async () => {
      await expect(
        asApp(
          tenantA,
          tx => tx.$executeRaw`
            INSERT INTO "BillingCredit" ("id", "tenantId", "sourceDossierId", "status")
            VALUES (${randomUUID()}, ${tenantA}, ${`d-src-st-${run}`}, 'EXPIRED')`
        )
      // 'EXPIRED' viole aussi BillingCredit_consumption_check (aucune des deux branches ne correspond) :
      // PostgreSQL rapporte la premiere contrainte evaluee, d'ou l'alternative.
      ).rejects.toThrow(/BillingCredit_(status|consumption)_check/);
    });

    it('refuse qu\'un dossier consomme son propre credit (BillingCredit_not_self_check)', async () => {
      const same = `d-self-${run}`;
      await expect(asApp(tenantA, tx => insertCredit(tx, tenantA, same, same))).rejects.toThrow(
        /BillingCredit_not_self_check/
      );
    });

    it('un cabinet ne voit pas et ne peut pas creer les credits d\'un autre', async () => {
      const source = `d-src-iso-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      const read = (tenant: string) =>
        asApp(
          tenant,
          tx => tx.$queryRaw<unknown[]>`SELECT 1 FROM "BillingCredit" WHERE "sourceDossierId" = ${source}`
        );
      expect(await read(tenantA)).toHaveLength(1);
      expect(await read(tenantB)).toHaveLength(0);
      await expect(asApp(tenantB, tx => insertCredit(tx, tenantA, `d-src-x-${run}`))).rejects.toThrow(
        RLS_VIOLATION
      );
    });
  });

  describe('BillingCredit : transitions (trigger BillingCredit_guard)', () => {
    const consume = (tx: Prisma.TransactionClient, source: string, consumer: string) =>
      tx.$executeRaw`
        UPDATE "BillingCredit"
        SET "status" = 'CONSUMED', "consumedByDossierId" = ${consumer}, "consumedAt" = NOW()
        WHERE "sourceDossierId" = ${source}`;

    it('AVAILABLE vers CONSUMED est autorise', async () => {
      const source = `d-tr-ok-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      expect(await asApp(tenantA, tx => consume(tx, source, `d-tr-ok-consumer-${run}`))).toBe(1);
    });

    it('un credit consomme ne peut pas etre reinitialise', async () => {
      const source = `d-tr-reset-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      await asApp(tenantA, tx => consume(tx, source, `d-tr-reset-consumer-${run}`));
      await expect(
        asApp(
          tenantA,
          tx => tx.$executeRaw`
            UPDATE "BillingCredit"
            SET "status" = 'AVAILABLE', "consumedByDossierId" = NULL, "consumedAt" = NULL
            WHERE "sourceDossierId" = ${source}`
        )
      ).rejects.toThrow(/BillingCredit consomme : modification interdite/);
    });

    it('un credit consomme ne peut pas etre supprime puis recree pour le meme dossier', async () => {
      const source = `d-tr-recreate-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      await asApp(tenantA, tx => consume(tx, source, `d-tr-recreate-consumer-${run}`));
      await expect(
        asApp(tenantA, tx => tx.$executeRaw`DELETE FROM "BillingCredit" WHERE "sourceDossierId" = ${source}`)
      ).rejects.toThrow(/BillingCredit consomme : suppression interdite/);
    });

    it('sourceDossierId et tenantId sont immuables', async () => {
      const source = `d-tr-immutable-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      await expect(
        asApp(
          tenantA,
          tx => tx.$executeRaw`UPDATE "BillingCredit" SET "sourceDossierId" = 'autre' WHERE "sourceDossierId" = ${source}`
        )
      ).rejects.toThrow(/immuables/);
    });

    it('un credit disponible peut etre supprime', async () => {
      const source = `d-tr-delete-ok-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      expect(
        await asApp(tenantA, tx => tx.$executeRaw`DELETE FROM "BillingCredit" WHERE "sourceDossierId" = ${source}`)
      ).toBe(1);
    });

    it('le role BYPASSRLS non superutilisateur est soumis aux memes transitions', async () => {
      const source = `d-tr-system-${run}`;
      await asApp(tenantA, tx => insertCredit(tx, tenantA, source));
      await asApp(tenantA, tx => consume(tx, source, `d-tr-system-consumer-${run}`));
      await expect(
        asRole(
          systemRole,
          null,
          tx => tx.$executeRaw`UPDATE "BillingCredit" SET "status" = 'AVAILABLE', "consumedByDossierId" = NULL,
            "consumedAt" = NULL WHERE "sourceDossierId" = ${source}`
        )
      ).rejects.toThrow(/BillingCredit consomme : modification interdite/);
    });

    it('la suppression d\'un cabinet reste possible malgre un credit consomme (cascade)', async () => {
      const source = `d-tr-cascade-${run}`;
      await asApp(tenantC, tx => insertCredit(tx, tenantC, source));
      await asApp(tenantC, tx => consume(tx, source, `d-tr-cascade-consumer-${run}`));
      await expect(db.tenant.delete({ where: { id: tenantC } })).resolves.toBeDefined();
      const [{ n }] = await db.$queryRaw<Array<{ n: bigint }>>`
        SELECT COUNT(*) AS n FROM "BillingCredit" WHERE "tenantId" = ${tenantC}`;
      expect(Number(n)).toBe(0);
    });
  });
});
