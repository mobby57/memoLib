/**
 * Test de bout en bout: soumission d'intake client -> facturation à l'usage.
 *
 * Réel: route POST /api/client/intake, PostgreSQL (RLS + lookup client), stockage chiffré local,
 *       service de facturation et son idempotence.
 * Simulé: session Clerk, rate limit, antivirus, et Stripe (sauf MEMOLIB_BILLING_LIVE_STRIPE=1).
 *
 * Lancer: npm run test:billing            (une fois)
 *         npm run test:billing:watch      (en continu)
 *
 * Sécurité: le test crée puis supprime son propre cabinet. Il refuse de tourner
 * si DATABASE_URL ne pointe pas sur localhost.
 */
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient, type Prisma } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const live = process.env.MEMOLIB_BILLING_LIVE_STRIPE === '1';

const state = vi.hoisted(() => {
  const isLive = process.env.MEMOLIB_BILLING_LIVE_STRIPE === '1';
  if (!isLive) process.env.STRIPE_SECRET_KEY = 'sk_test_fake_for_e2e';
  if (!process.env.ENCRYPTION_MASTER_KEY) {
    process.env.ENCRYPTION_MASTER_KEY = 'a'.repeat(64);
  }
  delete process.env.BLOB_READ_WRITE_TOKEN; // jamais d'upload Vercel pendant le test
  return {
    clerkUserId: null as string | null,
    meterEvents: [] as Array<{ identifier: string; customer: string }>,
    seenIdentifiers: new Set<string>(),
    failNext: 0,
  };
});

vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => ({ userId: state.clerkUserId }),
}));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: async () => ({ success: true, remaining: 100, reset: new Date() }),
}));
vi.mock('@/lib/security/antivirus', () => ({ scanDocumentAsync: async () => undefined }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// Faux Stripe qui reproduit le comportement observé en test mode:
// un identifier déjà utilisé est rejeté avec "An event already exists with identifier ...".
vi.mock('stripe', async importOriginal => {
  if (process.env.MEMOLIB_BILLING_LIVE_STRIPE === '1') return importOriginal();
  class FakeStripe {
    billing = {
      meterEvents: {
        create: async (params: {
          identifier: string;
          payload: { stripe_customer_id: string };
        }) => {
          if (state.failNext > 0) {
            state.failNext -= 1;
            throw new Error('Simulated Stripe outage');
          }
          if (state.seenIdentifiers.has(params.identifier)) {
            throw new Error(`An event already exists with identifier ${params.identifier}.`);
          }
          state.seenIdentifiers.add(params.identifier);
          state.meterEvents.push({
            identifier: params.identifier,
            customer: params.payload.stripe_customer_id,
          });
          return { identifier: params.identifier };
        },
      },
    };
  }
  return { default: FakeStripe };
});

const databaseUrl = process.env.DATABASE_URL ?? '';
const isLocalDb = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(databaseUrl);
const stripeCustomerId = live
  ? process.env.MEMOLIB_BILLING_TEST_CUSTOMER ?? ''
  : 'cus_e2e_fake';

describe.skipIf(!isLocalDb || (live && !stripeCustomerId))(
  'Intake client -> facturation à l’usage (bout en bout)',
  () => {
    const db = new PrismaClient();
    const run = randomUUID().slice(0, 8);
    const tenantId = `t-e2e-${run}`;
    const planId = `plan-e2e-${run}`;
    const lawyerId = `u-lawyer-${run}`;
    const clientUserId = `u-client-${run}`;
    const clerkClientId = `clerk_client_${run}`;
    const clerkStrangerId = `clerk_stranger_${run}`;
    const vaultDir = mkdtempSync(join(tmpdir(), 'memolib-e2e-vault-'));
    process.env.VAULT_STORAGE_ROOT = vaultDir;

    let POST: (req: Request) => Promise<Response>;
    let billDossierUsage: typeof import('@/lib/billing/usage-billing-safe').billDossierUsage;

    async function asTenant<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
      return db.$transaction(async tx => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant', ${tenantId}, true)`;
        return fn(tx);
      });
    }

    /** Crée un dossier avec un accès client actif, comme après une invitation acceptée. */
    async function createDossierWithClientAccess(label: string) {
      const dossierId = `d-${label}-${run}`;
      const clientId = `c-${label}-${run}`;
      await asTenant(async tx => {
        await tx.client.create({
          data: {
            id: clientId,
            tenantId,
            firstName: 'Test',
            lastName: label,
            email: `${label}-${run}@e2e.test`,
            updatedAt: new Date(),
          },
        });
        await tx.dossier.create({
          data: {
            id: dossierId,
            tenantId,
            numero: `E2E-${label}-${run}`,
            clientId,
            typeDossier: 'oqtf',
            updatedAt: new Date(),
          },
        });
        const invitation = await tx.invitation.create({
          data: {
            email: `client-${run}@e2e.test`,
            tenantId,
            dossierId,
            lawyerId,
            tokenHash: `hash-${label}-${run}`,
            expiresAt: new Date(Date.now() + 86_400_000),
            status: 'ACCEPTED',
          },
        });
        await tx.accessGrant.create({
          data: { tenantId, invitationId: invitation.id, clientUserId, dossierId, status: 'ACTIVE' },
        });
      });
      return dossierId;
    }

    async function readDossier(dossierId: string) {
      return asTenant(tx =>
        tx.dossier.findUniqueOrThrow({
          where: { id: dossierId },
          select: { clientCompletedAt: true, billedAt: true },
        })
      );
    }

    function submitIntake(dossierId: string, clerkUserId = clerkClientId) {
      state.clerkUserId = clerkUserId;
      return POST(
        new Request('http://localhost/api/client/intake', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            dossierId,
            originalLang: 'fr',
            answers: { nom: 'Benali', prenom: 'Ahmed', adresse: '12 rue de la Paix', recit: 'Récit.' },
          }),
        })
      );
    }

    const eventsFor = (dossierId: string) =>
      state.meterEvents.filter(event => event.identifier === `dossier-${dossierId}`);

    async function waitUntilBilled(dossierId: string) {
      await vi.waitFor(
        async () => expect((await readDossier(dossierId)).billedAt).not.toBeNull(),
        { timeout: 15_000, interval: 200 }
      );
    }

    beforeAll(async () => {
      await db.plan.create({
        data: {
          id: planId,
          name: `e2e-${run}`,
          displayName: 'E2E',
          priceMonthly: 0,
          priceYearly: 0,
          updatedAt: new Date(),
        },
      });
      await db.tenant.create({
        data: {
          id: tenantId,
          name: `Cabinet E2E ${run}`,
          subdomain: `e2e-${run}`,
          planId,
          stripeCustomerId,
          updatedAt: new Date(),
        },
      });
      await asTenant(async tx => {
        await tx.user.create({
          data: {
            id: lawyerId,
            email: `lawyer-${run}@e2e.test`,
            name: 'Avocat E2E',
            password: 'not-used',
            role: 'AVOCAT',
            tenantId,
            updatedAt: new Date(),
          },
        });
        await tx.user.create({
          data: {
            id: clientUserId,
            clerkUserId: clerkClientId,
            email: `client-${run}@e2e.test`,
            name: 'Client E2E',
            password: 'not-used',
            role: 'CLIENT',
            tenantId,
            updatedAt: new Date(),
          },
        });
      });

      ({ POST } = await import('@/app/api/client/intake/route'));
      ({ billDossierUsage } = await import('@/lib/billing/usage-billing-safe'));
    }, 60_000);

    beforeEach(() => {
      state.failNext = 0;
    });

    afterAll(async () => {
      await db.tenant.deleteMany({ where: { id: tenantId } }); // cascade sur toutes les données
      await db.plan.deleteMany({ where: { id: planId } });
      await db.$disconnect();
      rmSync(vaultDir, { recursive: true, force: true });
    });

    it('facture le dossier une fois après la soumission de l’intake', async () => {
      const dossierId = await createDossierWithClientAccess('nominal');
      expect(await readDossier(dossierId)).toEqual({ clientCompletedAt: null, billedAt: null });

      const response = await submitIntake(dossierId);
      expect(response.status).toBe(201);

      await waitUntilBilled(dossierId);
      const after = await readDossier(dossierId);
      expect(after.clientCompletedAt).not.toBeNull();

      if (!live) {
        expect(eventsFor(dossierId)).toEqual([
          { identifier: `dossier-${dossierId}`, customer: stripeCustomerId },
        ]);
      }

      const intakeDocs = await asTenant(tx =>
        tx.document.count({ where: { dossierId, category: 'client-intake' } })
      );
      expect(intakeDocs).toBe(1);
    });

    it('ne refacture pas une re-soumission et garde la première date de complétion', async () => {
      const dossierId = await createDossierWithClientAccess('resubmit');
      expect((await submitIntake(dossierId)).status).toBe(201);
      await waitUntilBilled(dossierId);
      const first = await readDossier(dossierId);

      expect((await submitIntake(dossierId)).status).toBe(201);
      await new Promise(resolve => setTimeout(resolve, 1_000)); // laisse la facturation asynchrone finir

      const second = await readDossier(dossierId);
      expect(second.clientCompletedAt).toEqual(first.clientCompletedAt);
      expect(second.billedAt).toEqual(first.billedAt);
      if (!live) expect(eventsFor(dossierId)).toHaveLength(1);
    });

    it.skipIf(live)('ne facture qu’une fois sous soumissions concurrentes', async () => {
      const dossierId = await createDossierWithClientAccess('concurrent');
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => submitIntake(dossierId))
      );
      expect(responses.map(response => response.status)).toEqual([201, 201, 201, 201, 201]);

      await waitUntilBilled(dossierId);
      await new Promise(resolve => setTimeout(resolve, 1_000));
      expect(eventsFor(dossierId)).toHaveLength(1);
    });

    it.skipIf(live)('libère la réservation si Stripe échoue, puis facture au réessai', async () => {
      const dossierId = await createDossierWithClientAccess('outage');
      await asTenant(tx =>
        tx.dossier.update({ where: { id: dossierId }, data: { clientCompletedAt: new Date() } })
      );

      state.failNext = 1;
      await expect(billDossierUsage(dossierId, tenantId)).rejects.toThrow('Simulated Stripe outage');
      expect((await readDossier(dossierId)).billedAt).toBeNull();

      await expect(billDossierUsage(dossierId, tenantId)).resolves.toBe('billed');
      expect(eventsFor(dossierId)).toHaveLength(1);
    });

    it.skipIf(live)('garde billedAt si Stripe a déjà l’événement (réponse perdue)', async () => {
      const dossierId = await createDossierWithClientAccess('lost-response');
      await asTenant(tx =>
        tx.dossier.update({ where: { id: dossierId }, data: { clientCompletedAt: new Date() } })
      );
      state.seenIdentifiers.add(`dossier-${dossierId}`); // Stripe a l'événement, l'app ne le sait pas

      await expect(billDossierUsage(dossierId, tenantId)).resolves.toBe('already-billed');
      expect((await readDossier(dossierId)).billedAt).not.toBeNull();
    });

    it('facture chaque dossier séparément pour un client qui en a plusieurs', async () => {
      // Même utilisateur client, deux jugements différents donc deux dossiers.
      const premier = await createDossierWithClientAccess('jugement-1');
      const second = await createDossierWithClientAccess('jugement-2');

      expect((await submitIntake(premier)).status).toBe(201);
      await waitUntilBilled(premier);
      expect((await readDossier(second)).billedAt).toBeNull(); // le second n'est pas touché

      expect((await submitIntake(second)).status).toBe(201);
      await waitUntilBilled(second);

      if (!live) {
        expect(eventsFor(premier)).toHaveLength(1);
        expect(eventsFor(second)).toHaveLength(1);
      }
    });

    it('ne facture pas un dossier dont l’intake n’a pas été soumis', async () => {
      const dossierId = await createDossierWithClientAccess('not-ready');
      await expect(billDossierUsage(dossierId, tenantId)).resolves.toBe('not-ready');
      expect(await readDossier(dossierId)).toEqual({ clientCompletedAt: null, billedAt: null });
    });

    it('refuse l’intake à un utilisateur sans accès au dossier', async () => {
      const dossierId = await createDossierWithClientAccess('forbidden');
      expect((await submitIntake(dossierId, clerkStrangerId)).status).toBe(403);
      expect(await readDossier(dossierId)).toEqual({ clientCompletedAt: null, billedAt: null });
    });
  }
);
