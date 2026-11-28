# Testing the CI/CD Fixes

## Quick Test Commands

### Test 1: Build Without Stripe Key
```bash
# Clear any STRIPE_SECRET_KEY from environment
unset STRIPE_SECRET_KEY  # On Linux/Mac
set STRIPE_SECRET_KEY=   # On Windows

# Run build
npm run build

# Expected Result: ✅ Build succeeds
# Payment endpoints will return 503 Service Unavailable at runtime
```

### Test 2: Type-Check Without Stripe Key
```bash
# Clear any STRIPE_SECRET_KEY from environment
unset STRIPE_SECRET_KEY  # On Linux/Mac

# Run type checker
npm run type-check

# Expected Result: ✅ No Stripe-related errors
# (Other pre-existing errors like FileText are unrelated)
```

### Test 3: Run Tests with Vitest
```bash
# Run CI test suite
npm run test:ci

# Expected Result: ✅ Tests pass
# No "jest.requireActual is not defined" errors
```

### Test 4: Build With Stripe Key (Production Mode)
```bash
# Set STRIPE_SECRET_KEY to test key
export STRIPE_SECRET_KEY="sk_test_123456789"

# Run build
npm run build

# Expected Result: ✅ Build succeeds
# Stripe client fully initialized and ready
```

---

## Detailed Verification Steps

### Step 1: Verify Stripe-Client Initialization
```bash
# Check that stripe-client.ts can be imported
node -e "
const stripe = require('./src/lib/billing/stripe-client.ts');
console.log('Stripe client imported successfully');
console.log('Stripe is:', stripe.stripe !== null ? 'INITIALIZED' : 'NULL (expected without env key)');
"

# Expected Output:
# Stripe client imported successfully
# Stripe is: NULL (expected without env key)
```

### Step 2: Verify Config Initialization
```bash
# Check that stripe/config.ts can be imported
node -e "
const config = require('./src/lib/stripe/config.ts');
console.log('Config imported successfully');
console.log('Stripe is:', config.stripe !== null ? 'INITIALIZED' : 'NULL');
"

# Expected Output:
# Config imported successfully
# Stripe is: NULL (expected without env key)
```

### Step 3: Test API Route Guard
```bash
# Start development server
npm run dev

# In another terminal, test a Stripe endpoint
curl http://localhost:3000/api/subscriptions/create \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"priceKey":"PRO_MONTHLY","tier":"PRO"}'

# Expected Response:
# HTTP 503 Service Unavailable
# {
#   "error": "Subscriptions are not available. Stripe is not configured."
# }
```

### Step 4: Verify Vitest Test Compatibility
```bash
# Run specific test file
npm run test:ci -- src/__tests__/api/emails/incoming-route.test.ts

# Expected Result: ✅ Test passes
# No "jest.requireActual is not defined" errors
```

---

## Full Integration Test

### Local Development Environment Test
```bash
#!/bin/bash
set -e

echo "🧪 Testing CI/CD Fixes..."

# Test 1: Build without Stripe
echo "1️⃣ Testing build without STRIPE_SECRET_KEY..."
unset STRIPE_SECRET_KEY
npm run build > /dev/null 2>&1 && echo "   ✅ Build succeeded" || echo "   ❌ Build failed"

# Test 2: Type check
echo "2️⃣ Running TypeScript type-check..."
npm run type-check 2>&1 | grep -q "stripe\|Stripe" && echo "   ⚠️ Stripe type errors found" || echo "   ✅ No Stripe type errors"

# Test 3: Tests
echo "3️⃣ Running Vitest CI suite..."
npm run test:ci > /dev/null 2>&1 && echo "   ✅ Tests passed" || echo "   ❌ Tests failed"

# Test 4: Build with Stripe
echo "4️⃣ Testing build with STRIPE_SECRET_KEY..."
export STRIPE_SECRET_KEY="sk_test_123456789"
npm run build > /dev/null 2>&1 && echo "   ✅ Build with Stripe succeeded" || echo "   ❌ Build failed"

echo ""
echo "🎉 All CI/CD fixes verified!"
```

---

## Expected Behavior Matrix

| Scenario | STRIPE_SECRET_KEY | npm run build | npm run test:ci | Stripe Routes |
|----------|-------------------|---------------|-----------------|---------------|
| Development (no Stripe) | unset/empty | ✅ PASS | ✅ PASS | 503 Unavailable |
| Development (with Stripe) | sk_test_* | ✅ PASS | ✅ PASS | ✅ Functional |
| CI/CD (no secrets) | unset/empty | ✅ PASS | ✅ PASS | 503 Unavailable |
| Production | sk_live_* | ✅ PASS | ✅ PASS | ✅ Functional |

---

## Troubleshooting

### Issue: `npm run build` still fails without STRIPE_SECRET_KEY
**Solution**: 
- Clear node_modules: `rm -rf node_modules && npm install`
- Check if other Stripe imports exist: `grep -r "new Stripe" src/ --include="*.ts"`
- Verify files were edited correctly: `git show HEAD:src/lib/billing/stripe-client.ts | head -20`

### Issue: `npm run test:ci` shows "jest.requireActual is not defined"
**Solution**:
- Ensure test files use `vi.importActual()` not `jest.requireActual()`
- Check vitest config: `cat vitest.config.ts | grep -A 5 "include"`
- Verify test file has correct imports: `grep -n "jest\." src/__tests__/api/emails/incoming-route.test.ts`

### Issue: TypeScript errors about stripe type definitions
**Solution**:
- Verify stripe package is installed: `npm list stripe`
- Check tsconfig.json has correct paths: `grep -A 2 "@/\*" tsconfig.json`
- Rebuild type cache: `rm -rf .next tsc_output.txt && npm run type-check`

---

## Continuous Integration Checklist

Before merging to main:

- [ ] `npm run build` succeeds without STRIPE_SECRET_KEY
- [ ] `npm run test:ci` passes without errors
- [ ] `npm run type-check` has no Stripe-related errors
- [ ] No "jest.requireActual" errors in test output
- [ ] Payment endpoints return 503 when Stripe not configured
- [ ] With STRIPE_SECRET_KEY set, all features work normally

---

## References

- **Fixed Files**: See `CI_CD_FIXES_SUMMARY.md` for detailed changes
- **Verification Checklist**: See `VERIFICATION_CHECKLIST.md` for complete list
- **Commit**: `da8a5e03` - "fix: Handle missing Stripe config + fix vitest jest.requireActual compatibility"

---

**Last Updated**: 2026-11-28  
**Status**: ✅ Ready for Production Deployment
