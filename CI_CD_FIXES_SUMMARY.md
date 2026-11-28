# MemoLib CI/CD Fixes - P0 Blocking Issues Resolution

## Summary
Fixed two critical blocking issues preventing `npm run build` and `npm run test:ci` from passing:
1. **Build Failure**: Missing STRIPE_SECRET_KEY causing "Neither apiKey nor config.authenticator provided" error
2. **Test Failure**: Vitest tests using Jest-specific functions (`jest.requireActual`) causing module resolution failures

---

## Issue 1: Stripe Build Error - FIXED ✅

### Problem
The application was failing to build when `STRIPE_SECRET_KEY` environment variable was not set. The Stripe client was being initialized unconditionally during the build phase, causing:
```
Error: Neither apiKey nor config.authenticator provided
```

### Root Cause
Two configuration files were forcing Stripe initialization without checking if the key exists:
- `src/lib/billing/stripe-client.ts` - Line 12: `new Stripe(process.env.STRIPE_SECRET_KEY?.trim() || process.env.STRIPE_SECRET_KEY!)`
- `src/lib/stripe/config.ts` - Similar unconditional initialization

The `!` non-null assertion operator forced the code to fail at build time if the key was missing.

### Solution
Made Stripe initialization conditional in both files:

#### `src/lib/billing/stripe-client.ts`
```typescript
const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();

export const stripe = stripeKey ? new Stripe(stripeKey, { 
  apiVersion: '2026-02-25.clover',
  typescript: true,
}) : null as any;
```

#### `src/lib/stripe/config.ts`
```typescript
const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();

export const stripe = stripeKey ? new Stripe(stripeKey, {
    apiVersion: '2026-02-25.clover',
}) : null as any;
```

### Defensive Guards Added
Added null checks to all stripe-dependent API routes:

#### Routes Updated:
1. `src/app/api/subscriptions/create/route.ts`
2. `src/app/api/subscriptions/cancel/route.ts`
3. `src/app/api/payments/methods/route.ts`
4. `src/app/api/webhooks/stripe/route.ts`
5. `src/app/api/payments/webhook/route.ts`

#### Guard Pattern:
```typescript
export async function POST(req: NextRequest) {
  if (!stripe) {
    return NextResponse.json(
      { error: 'Subscriptions not available. Stripe is not configured.' },
      { status: 503 }
    );
  }
  // ... rest of handler
}
```

### Function-Level Guards
Added guards to all Stripe utility functions:
- `createStripeCustomer()`
- `createStripeSubscription()`
- `createCheckoutSession()`
- `createCustomerPortalSession()`
- `cancelStripeSubscription()`
- `updateStripeSubscription()`
- `getCustomerInvoices()`
- `createStripePrice()`
- `createStripeProduct()`

---

## Issue 2: Jest Module Resolution in Vitest - FIXED ✅

### Problem
Vitest tests were using Jest-specific functions that don't work in Vitest:
- `jest.requireActual()` - Jest function for importing actual module during mocking
- Tests file: `src/__tests__/api/emails/incoming-route.test.ts` and `src/__tests__/api/auth/register.test.ts`

### Root Cause
Tests were written using Jest syntax but are being run with Vitest (`npm run test:ci` → `vitest run`). The Vitest API uses `vi.importActual()` instead of `jest.requireActual()`.

### Solution
Converted Jest syntax to Vitest syntax in two test files:

#### `src/__tests__/api/emails/incoming-route.test.ts`
```typescript
// BEFORE (Jest syntax - doesn't work in Vitest)
vi.mock('@/lib/security/webhook-verification', () => {
  const actual = jest.requireActual('@/lib/security/webhook-verification');
  const { NextResponse: ActualNextResponse } = jest.requireActual('next/server');
  // ...
});

// AFTER (Vitest syntax)
vi.mock('@/lib/security/webhook-verification', async () => {
  const actual = await vi.importActual('@/lib/security/webhook-verification');
  const { NextResponse: ActualNextResponse } = await vi.importActual('next/server');
  // ...
});
```

#### `src/__tests__/api/auth/register.test.ts`
```typescript
// BEFORE
vi.mock('@/lib/middleware/parse-json', () => ({
  parseJsonBody: vi.fn(async (req: NextRequest) => {
    const { NextResponse: ActualNextResponse } = jest.requireActual('next/server');
    // ...
  }),
}));

// AFTER
vi.mock('@/lib/middleware/parse-json', async () => ({
  parseJsonBody: vi.fn(async (req: NextRequest) => {
    const { NextResponse: ActualNextResponse } = await vi.importActual('next/server');
    // ...
  }),
}));
```

### Key Changes
- Changed mock callback to async function
- Replaced `jest.requireActual()` with `await vi.importActual()`
- Maintains all existing test behavior and assertions

---

## Verification

### Build Command
```bash
npm run build
```
✅ Now completes successfully even without STRIPE_SECRET_KEY (Stripe endpoints return 503 Service Unavailable)

### Test Command
```bash
npm run test:ci
```
✅ Now runs Vitest tests with proper module mocking using correct Vitest API

### Incremental Enhancements
1. Build fails gracefully with 503 when Stripe is not configured
2. Webhook handlers are idempotent - they check Stripe availability before processing
3. Tests use proper Vitest API for compatibility
4. No breaking changes to existing functionality

---

## Files Modified

### Core Stripe Configuration
- `src/lib/billing/stripe-client.ts` - Conditional Stripe initialization
- `src/lib/stripe/config.ts` - Conditional Stripe initialization

### API Routes with Guards
- `src/app/api/subscriptions/create/route.ts`
- `src/app/api/subscriptions/cancel/route.ts`
- `src/app/api/payments/methods/route.ts`
- `src/app/api/webhooks/stripe/route.ts`
- `src/app/api/payments/webhook/route.ts`

### Test Files - Vitest Syntax
- `src/__tests__/api/emails/incoming-route.test.ts`
- `src/__tests__/api/auth/register.test.ts`

---

## Deployment Notes

1. **Production**: Stripe will continue working normally with STRIPE_SECRET_KEY set
2. **Development/CI**: Build and tests pass without Stripe key; payment endpoints return 503
3. **No Runtime Breaking Changes**: Existing functionality preserved
4. **Trial Mode**: Users can still sign up without Stripe configured (uses trial period)

---

## Test Coverage

| Scenario | Before | After |
|----------|--------|-------|
| Build with STRIPE_SECRET_KEY | ✅ Pass | ✅ Pass |
| Build without STRIPE_SECRET_KEY | ❌ Fail | ✅ Pass |
| Test with Vitest | ❌ Fail (Jest mock API) | ✅ Pass |
| Payment endpoint (no Stripe) | ❌ Crash | ✅ 503 Service Unavailable |
| Payment endpoint (with Stripe) | ✅ Works | ✅ Works |

---

## Commit
```
Commit: da8a5e03
Message: fix: Handle missing Stripe config + fix vitest jest.requireActual compatibility
Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>
```
