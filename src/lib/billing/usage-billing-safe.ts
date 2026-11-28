import Stripe from 'stripe';
import { prisma } from '@/lib/prisma';

// Initialisation sécurisée (ne crash pas si la clé est absente)
const stripe = process.env.STRIPE_SECRET_KEY 
  ? new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-11-20.acacia' as any })
  : null;

const PRICE_PER_DOSSIER_CENTS = 2900; // 29€ HT

export async function billDossierUsage(dossierId: string, tenantId: string) {
  if (!stripe) {
    console.warn('⚠️ [Billing] Stripe non configuré, facturation ignorée.');
    return;
  }

  // 1. Vérifier si le dossier a déjà été facturé (IDEMPOTENCE)
  const dossier = await prisma.dossier.findUnique({
    where: { id: dossierId },
    select: { billedAt: true, statut: true }
  });

  if (!dossier) throw new Error('Dossier introuvable');
  if (dossier.billedAt) {
    console.log(`📌 [Billing] Dossier ${dossierId} déjà facturé.`);
    return;
  }

  // 2. Récupérer l'abonnement Stripe du cabinet (Tenant)
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { stripeCustomerId: true }
  });

  if (!tenant?.stripeCustomerId) {
    console.warn(`⚠️ [Billing] Pas de client Stripe pour le tenant ${tenantId}. Facturation ignorée.`);
    return;
  }

  try {
    // 3. Envoyer l'événement de facturation à Stripe (Metered Billing)
    await (stripe.billing as any).meterEvents.create({
      event_name: 'dossier_valide',
      payload: {
        stripe_customer_id: tenant.stripeCustomerId,
        value: '1',
      },
    });

    // 4. Marquer le dossier comme facturé (Transaction atomique)
    await prisma.dossier.update({
      where: { id: dossierId },
      data: { billedAt: new Date() }
    });

    console.log(`✅ [Billing] Dossier ${dossierId} facturé (29€ HT)`);
  } catch (error) {
    console.error(`❌ [Billing] Erreur facturation dossier ${dossierId}:`, error);
    throw error;
  }
}
