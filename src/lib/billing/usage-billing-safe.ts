import Stripe from 'stripe';
import { logger } from '@/lib/logger';
import { withTenantContext, withTenantContextTransaction } from '@/lib/prisma';

// Initialisation sécurisée (ne crash pas si la clé est absente)
const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-11-20.acacia' as any })
  : null;

// Prix par dossier validé: 29 € HT. Le montant est porté par le Price Stripe lié au meter
// `dossier_valide`; la valeur envoyée ici est uniquement la quantité (1 dossier).
export const METER_EVENT_NAME = 'dossier_valide';

export type BillDossierResult =
  | 'billed'
  | 'already-billed'
  | 'not-ready'
  | 'not-configured'
  | 'no-customer';

function isDuplicateMeterEventError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : '';
  return /event already exists with identifier/i.test(message);
}

/**
 * Facture un dossier une seule fois, dès que le client a soumis son formulaire d'intake
 * (`clientCompletedAt` renseigné par la route d'intake).
 *
 * Idempotence:
 *  1. Le dossier est "réservé" par un UPDATE atomique conditionnel (billedAt IS NULL).
 *     Deux requêtes concurrentes ne peuvent pas toutes les deux passer.
 *  2. L'événement Stripe porte un `identifier` déterministe: Stripe rejette les doublons.
 *  3. Si l'envoi à Stripe échoue, la réservation est annulée pour permettre un nouvel essai.
 */
export async function billDossierUsage(
  dossierId: string,
  tenantId: string
): Promise<BillDossierResult> {
  if (!stripe) {
    logger.warn('[Billing] Stripe non configuré, facturation ignorée', { dossierId });
    return 'not-configured';
  }

  const tenant = await withTenantContext<{ stripeCustomerId: string | null } | null>(tenantId, tx =>
    tx.tenant.findUnique({ where: { id: tenantId }, select: { stripeCustomerId: true } })
  );
  if (!tenant?.stripeCustomerId) {
    logger.warn('[Billing] Pas de client Stripe pour le tenant, facturation ignorée', { tenantId });
    return 'no-customer';
  }

  // Réservation atomique: le dossier doit appartenir au tenant, être complété par le client,
  // et ne pas être déjà facturé.
  const claimed = await withTenantContextTransaction(tenantId, async tx => {
    const { count } = await tx.dossier.updateMany({
      where: { id: dossierId, tenantId, billedAt: null, clientCompletedAt: { not: null } },
      data: { billedAt: new Date() },
    });
    if (count === 1) return 'claimed' as const;

    const existing = await tx.dossier.findFirst({
      where: { id: dossierId, tenantId },
      select: { billedAt: true },
    });
    return existing?.billedAt ? ('already-billed' as const) : ('not-ready' as const);
  });

  if (claimed !== 'claimed') return claimed;

  try {
    await (stripe.billing as any).meterEvents.create({
      event_name: METER_EVENT_NAME,
      identifier: `dossier-${dossierId}`,
      payload: {
        stripe_customer_id: tenant.stripeCustomerId,
        value: '1',
      },
    });
    logger.info('[Billing] Dossier facturé', { dossierId, tenantId });
    return 'billed';
  } catch (error) {
    // Stripe rejette un identifier déjà utilisé: l'événement existe donc déjà, le dossier
    // est bien facturé. On conserve billedAt au lieu de libérer la réservation.
    if (isDuplicateMeterEventError(error)) {
      logger.info('[Billing] Événement déjà enregistré chez Stripe', { dossierId, tenantId });
      return 'already-billed';
    }

    // Annule la réservation pour qu'un nouvel essai soit possible.
    await withTenantContext(tenantId, tx =>
      tx.dossier.updateMany({ where: { id: dossierId, tenantId }, data: { billedAt: null } })
    ).catch(releaseError => {
      logger.error('[Billing] Impossible de libérer la réservation', {
        dossierId,
        error: releaseError instanceof Error ? releaseError.message : 'UnknownError',
      });
    });
    throw error;
  }
}
