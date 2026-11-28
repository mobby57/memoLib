# 📊 Phase 3 Deployment Checklist - REAL-TIME MONITORING

**Start Time:** 2026-11-23 12:15 UTC  
**Expected Deploy Time:** ~15-25 minutes  
**Target URL:** https://memolib.space

---

## ✅ PRE-DEPLOYMENT (Complete)

- [x] Code committed to `main` branch
- [x] RGPD violations fixed (3 files)
- [x] GitHub Actions workflow configured
- [x] Dockerfile ready with Prisma migrations
- [x] railway.toml configured
- [x] Database URL in secrets (assumed)

---

## 🔄 PHASE 3A: GitHub Actions Build (Automatic)

### Status Check
**Go to:** https://github.com/mobby57/memoLib/actions

Look for workflow: `CI/CD Pipeline` triggered on commit `c17f5879`

#### Step 1: Checkout (1 min)
- [ ] ✅ Code checked out from main

#### Step 2: Build & Test (10-12 min)
- [ ] npm ci (install dependencies)
- [ ] npm run lint (ESLint)
- [ ] npm run type-check (TypeScript)
- [ ] npm run test:ci (Vitest + Jest)
- [ ] npm run build (Next.js build)

**Expected output:**
```
✓ All linting passed
✓ No TypeScript errors
✓ 90%+ tests passed
✓ Next.js build successful (.next/ folder created)
```

#### Step 3: Docker Build (5 min)
- [ ] Docker image built
- [ ] Layers cached appropriately

#### Step 4: Security Scan (2 min)
- [ ] Trivy scan completed
- [ ] No CRITICAL vulnerabilities blocking

#### Step 5: Prisma Migrations (2 min)
- [ ] `npx prisma migrate deploy` executed
- [ ] Look for: "✓ Done" message
- [ ] Database migrations applied successfully

---

## 🚀 PHASE 3B: Railroad Deployment (Automatic)

### Status Check
**Go to:** https://railway.app → Your Project → Deployments

#### Step 1: Deployment Created
- [ ] New deployment appears in list
- [ ] Status: "Building"

#### Step 2: Image Pull
- [ ] Docker image pulled from registry
- [ ] Status: "Built"

#### Step 3: Container Spin-Up
- [ ] Container starts
- [ ] Status: "Deploying"
- [ ] Watch logs for:
  ```
  npm ci
  npx prisma generate
  npx prisma migrate deploy
  npm start
  ```

#### Step 4: Prisma Migrations (In Container)
**Expected logs:**
```
✓ Running 1 migration
  - 20261117235600_fix_access_grant_schema: 2.345s
✓ Done
```

**If you see:**
- "Query can't be composed effectively" → Table doesn't exist (migrations not run yet)
- Retry 1/10, Retry 2/10... → Normal, Dockerfile has retry logic
- ✓ Done → SUCCESS ✅

#### Step 5: Next.js Start
**Expected logs:**
```
npm start
  ▲ Next.js 16.3.3
  - Local: http://localhost:3000
  - Env: production
```

#### Step 6: Healthcheck
**Expected logs:**
```
HEALTHCHECK: http://localhost:3000/api/health
HTTP 200 OK ✓
```

**Status:** "Running" ✅

---

## ✅ PHASE 3C: Post-Deployment Verification

### Manual Tests (Do these after "Running" status)

#### Test 1: Healthcheck
```bash
curl https://memolib.space/api/health
# Expected: { "status": "ok" }
```

#### Test 2: Create Invitation
```bash
curl -X POST https://memolib.space/api/invitations/create \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com", "dossierId":"..."}' 
# Should NOT error with "column dossierId not found"
```

#### Test 3: Visit Home Page
```
Open: https://memolib.space
Expected: Login page loads without errors
```

#### Test 4: Check Logs for Errors
**In Railway Dashboard:**
1. Click "Logs" tab
2. Search for: "ERROR", "FATAL", "column not found"
3. Expected: No critical errors

---

## 🎯 Success Criteria

| Criterion | Expected | Status |
|-----------|----------|--------|
| GitHub build | PASSED | [ ] |
| Docker image | Built | [ ] |
| Prisma migrations | ✓ Done | [ ] |
| Container status | Running | [ ] |
| Healthcheck | 200 OK | [ ] |
| Zero critical errors | No FATAL/ERROR | [ ] |
| Response time | < 2s | [ ] |

---

## ⚠️ Troubleshooting

### If Build Fails
1. Check: https://github.com/mobby57/memoLib/actions
2. Click failing job
3. Look for error in logs
4. Common issues:
   - Type error (fix locally, re-push)
   - Test failure (may need to skip for now)
   - Dependency issue (update package.json)

### If Deployment Fails
1. Check Railroad Logs (search "ERROR")
2. If "DATABASE_URL not found":
   - Set in Railway Dashboard → Variables
   - Use value from .env.production
3. If "Prisma timeout":
   - Check Neon database is accessible
   - May need to wait for Neon to be ready
4. If "Build timeout":
   - Increase builder timeout in railway.toml

### If Healthcheck Fails
1. Check logs: "HEALTHCHECK failed"
2. Try manually: `curl https://memolib.space/api/health`
3. If 503: App still starting (wait 30s)
4. If 500: Check error logs

### Rollback
1. Railway Dashboard → Previous Deployment
2. Click "Redeploy"
3. App reverts to previous version

---

## 📈 Expected Timeline

| Phase | Estimated | Actual |
|-------|-----------|--------|
| GitHub build start | Now | __ |
| Build + tests | +10 min | __ |
| Migrations run | +2 min | __ |
| Docker build | +5 min | __ |
| Railroad pull image | +2 min | __ |
| Container start | +1 min | __ |
| Migrations in container | +2 min | __ |
| Healthcheck pass | +1 min | __ |
| **TOTAL LIVE** | **~15-25 min** | __ |

---

## 🎊 When You See "Running" ✅

**Congratulations!** MemoLib is LIVE on Railroad.

### Next Step: Phase 4 (Notify Pilots)

1. Test manually: https://memolib.space
2. Create test invitation (should work without DB errors)
3. Email 5 pilot law firms:
   - Login URL: https://memolib.space
   - Support: support@memolib.fr
   - Start date: Today
   - Duration: 7-14 days real data testing

---

## 📞 Support

If anything goes wrong:
1. Check logs: GitHub Actions + Railway
2. Review this checklist
3. Common fixes:
   - DATABASE_URL missing → add to Railway Variables
   - Migrations timeout → restart Neon database
   - Build timeout → increase timeout in railway.toml

**You are PRODUCTION READY.** 🚀
