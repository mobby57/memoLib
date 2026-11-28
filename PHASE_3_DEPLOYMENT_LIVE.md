# 🚀 Phase 3: Railroad Deployment - LIVE NOW

**Status:** ✅ Code pushed to `main` on GitHub  
**Triggered:** Automatic GitHub Actions CI/CD pipeline

## Deployment Timeline

### Step 1: GitHub Actions Build (Automatic)
- **Trigger:** Push to `main` detected ✅
- **Action:** `.github/workflows/deploy.yml` starts automatically
- **What happens:**
  1. Checkout code from `main`
  2. Install dependencies (npm ci)
  3. Run tests (vitest + jest)
  4. Build Next.js (npm run build)
  5. Build Docker image
  6. Push image to Docker registry

**Timeline:** ~8-12 minutes

### Step 2: Railroad Deployment (Automatic)
- **Trigger:** Docker image ready
- **What happens:**
  1. Railroad pulls new Docker image
  2. Stops current container
  3. Spins up new container with new image
  4. **Runs migrations:** `npx prisma migrate deploy` (with 10x retry)
  5. Starts Next.js server: `npm start`
  6. Healthcheck: `GET /api/health`
  7. If healthy → deployment succeeds ✅

**Timeline:** ~2-4 minutes (after build)

### Step 3: Verification
- **URL:** Check https://memolib.space (or your Railroad domain)
- **Healthcheck:** GET https://memolib.space/api/health
- **Logs:** Railway Dashboard → Logs tab
- **Database:** Prisma migrations executed (IF NOT EXISTS safe)

---

## What Happens on Container Boot

```bash
# 1. Install deps
npm ci

# 2. Generate Prisma client
npx prisma generate

# 3. Build Next.js (with large heap for 250+ routes)
NODE_OPTIONS="--max-old-space-size=4096" npm run build

# 4. START CONTAINER
# Migrations run with retry logic (10x, 5s between attempts)
npx prisma migrate deploy
npm start
```

---

## Expected Behavior

### If Database Exists (Neon)
- Prisma reads migration history from `_prisma_migrations` table
- Applies only NEW migrations (20261117235600_fix_access_grant_schema + later)
- Columns added to `Invitation` and `AccessGrant`
- Routes `/api/invitations` start working ✅

### If Database is Empty (Fresh Neon)
- Prisma reads all migrations in order
- Applies ALL migrations (init → latest)
- Complete schema created from scratch
- Same result: fully functional ✅

---

## Monitoring

### During Deployment
1. Go to: **railway.app → Your Project → Deployments**
2. Watch status: Building → Built → Deploying → Running
3. Check logs for errors (search: "ERROR" or "FATAL")

### After Deployment
1. Check healthcheck: https://memolib.space/api/health
2. Expected response: `{ "status": "ok" }`
3. Test invitation flow:
   - POST /api/invitations/create
   - POST /api/invitations/accept
   - Both should work without "column not found" errors

### If Something Goes Wrong
1. Check Railroad Logs (search "ERROR")
2. Common issues:
   - `DATABASE_URL` missing → check env vars in Railway Dashboard
   - Migration timeout → check Neon status (may need restart)
   - Build failed → check GitHub Actions logs
3. **Rollback:** Previous deployment still running, can be reactivated in Railway

---

## Success Criteria

✅ Docker image built successfully  
✅ Container starts without errors  
✅ Prisma migrations complete (check logs for "✓ Done")  
✅ Healthcheck responds 200 OK  
✅ Next.js server listening on PORT  
✅ No "column not found" errors in logs  

---

## Next: Phase 4 (Notify Pilots)

Once deployment is live (2-4 hours from now):

1. Test manually: https://memolib.space
2. Create test invitation: /api/invitations/create
3. Accept test invitation: /api/invitations/accept
4. Email 5 pilot law firms with:
   - Login URL
   - Demo credentials
   - Support contact
   - Expected outcome: Real mailbox testing for 7-14 days

---

**Timeline to GO-LIVE:**
- Now: Code pushed ✅
- +10 min: GitHub Actions build
- +12 min: Railroad deployment
- +2 min: Container healthy
- **Total: ~15-20 minutes to LIVE** 🚀

**Check deployment status:**
```bash
# View real-time logs (if you have Railway CLI)
railway logs --follow

# Or manual: railway.app → Logs tab
```

---

**All automated. No manual steps needed.** 

When container is green (Running) → You are LIVE 🎉
