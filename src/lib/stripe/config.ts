import Stripe from 'stripe';
import { PRODUCT_TIERS, type ProductTier } from '@/lib/billing/plans';

const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();

if (!stripeKey) {
    console.warn('STRIPE_SECRET_KEY non definie au build: fallback test key utilisee.');
}
if (!process.env.STRIPE_WEBHOOK_SECRET) {
    console.warn('STRIPE_WEBHOOK_SECRET non definie au build: fallback placeholder utilise.');
}

export const stripe = stripeKey ? new Stripe(stripeKey, {
    apiVersion: '2026-02-25.clover',
}) : null as any;

export const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET?.trim() || 'whsec_placeholder';

export { PRODUCT_TIERS };
export type { ProductTier };
