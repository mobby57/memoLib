# 🚂 RAILROAD DEPLOYMENT GUIDE FOR MEMOLIB

**Status**: ✅ READY FOR DEPLOYMENT  
**Platform**: Railroad (not Vercel)  
**Timeline**: 30 minutes (automated)  
**Risk Level**: 🟢 LOW  

---

## 🎯 OVERVIEW

Railroad is a **container-based platform** perfect for full-stack Next.js apps. Unlike Vercel's serverless model, Railroad runs your entire app in a persistent Docker container with direct database access.

### Why Railroad for MemoLib?

```
Vercel (Serverless):              Railroad (Container):
├─ Cold starts ⚠️                 ├─ Always warm ✅
├─ Function-based API             ├─ Full Node.js server
├─ Expensive at scale              ├─ Transparent pricing
└─ 15 second timeout              └─ Full control
```

**MemoLib needs Railroad because:**
- Full-stack app (not just static)
- WebSocket support (email monitoring)
- Long-running processes (cron jobs)
- Direct database access
- Docker container ready
- No cold start tolerance

---

## 📋 PRE-DEPLOYMENT CHECKLIST

### Prerequisites
- [ ] GitHub account connected to Railroad
- [ ] Repository cloned and ready
- [ ] All phases 1-2 complete (database + RGPD)
- [ ] `npm run build` succeeds locally
- [ ] `npm run test` passes locally
- [ ] All changes committed to `main` branch
- [ ] Dockerfile present in root
- [ ] railway.toml configured
- [ ] Environment variables documented

### Verify Locally
```bash
# From project root
npm run build          # ✅ Should succeed
npm run test           # ✅ Should pass
npm start              # ✅ Should run on port 3000
```

---

## 🚀 STEP-BY-STEP DEPLOYMENT

### Step 1: Create Railroad Project (5 min)

**1.1 Login to Railroad**
```
1. Open: https://railway.app
2. Click: "Login" → GitHub authentication
3. Authorize: Grant permission to access repositories
```

**1.2 Create New Project**
```
1. Dashboard → "New Project"
2. Select: "Deploy from GitHub"
3. Find: mobby57/memoLib repository
4. Click: "Deploy Now"
5. Wait: Railroad creates the project
```

**1.3 Verify Project Created**
```
Expected screen:
├─ Project Name: memoLib
├─ Repository: mobby57/memoLib
├─ Branch: main (default)
├─ Status: Building...
└─ Logs: Real-time build output visible
```

### Step 2: Configure Environment Variables (5 min)

**2.1 Set Database Connection**
```
In Railroad Dashboard:
├─ Go to: Your Project → Variables
├─ Click: "New Variable"
├─ Key: DATABASE_URL
├─ Value: postgresql://[username]:[password]@[host]:[port]/[db]
└─ From: Neon Console → Dashboard → Connection String (Pooling)
```

**Example value from Neon:**
```
DATABASE_URL=postgresql://user_12345:password_xyz@ep-example-123.us-east-1.neon.tech:5432/memolib?sslmode=require
```

**2.2 Set NextAuth Configuration**
```
In Railroad Dashboard:

NEXTAUTH_URL = https://your-domain.up.railway.app
NEXTAUTH_SECRET = [generate with: openssl rand -hex 32]
```

**Generate NEXTAUTH_SECRET:**
```bash
# On your local machine:
openssl rand -hex 32
# Output: 8e9f2b...c3d4a5

# Copy this value to Railway → Variables → NEXTAUTH_SECRET
```

**2.3 Set All Other Required Variables**
```
REQUIRED (copy from .env.production):
├─ GOOGLE_CLIENT_ID
├─ GOOGLE_CLIENT_SECRET
├─ OUTLOOK_CLIENT_ID
├─ OUTLOOK_CLIENT_SECRET
├─ STRIPE_PUBLIC_KEY
├─ STRIPE_SECRET_KEY
├─ OPENAI_API_KEY
├─ SENTRY_AUTH_TOKEN
├─ UPSTASH_REDIS_REST_URL
├─ UPSTASH_REDIS_REST_TOKEN
└─ [all others from .env.production]

PRODUCTION-SPECIFIC:
├─ NODE_ENV = production
├─ NEXT_PUBLIC_API_URL = https://your-domain.up.railway.app
└─ NEXT_PUBLIC_APP_URL = https://your-domain.up.railway.app
```

**2.4 Verify All Variables Set**
```
In Railroad:
1. Go to: Variables tab
2. Count: Should see 15+ environment variables
3. Check: All sensitive keys are set
4. Verify: DATABASE_URL is from Neon (not local)
```

### Step 3: Configure Application Settings (5 min)

**3.1 Set Build Command**
```
In Railroad Dashboard:
├─ Go to: Deploy → Settings
├─ Build Command: npm run build
└─ Start Command: npm start
```

**3.2 Set Port**
```
In Railroad Dashboard:
├─ Go to: Deploy → Settings
├─ Port: 3000 (default)
├─ Health Check Path: /api/health
├─ Health Check Timeout: 100 seconds
```

**3.3 Set Resource Limits (Optional but Recommended)**
```
In Railroad Dashboard:
├─ Memory: 512 MB (minimum for Node.js + Next.js)
├─ CPU: 2 vCPU
└─ Note: Scales automatically, adjust as needed
```

### Step 4: Deploy (Automatic)

**4.1 Wait for Build**
```
Railroad automatically:
1. Clones repository from GitHub
2. Installs dependencies (npm install)
3. Runs build (npm run build)
4. Creates Docker image
5. Deploys to Railroad infrastructure

Expected duration: 10-15 minutes
Status: Watch "Logs" tab in real-time
```

**4.2 Monitor Build Progress**
```
In Railroad Logs, you should see:

✅ Cloning repository
✅ Installing dependencies
✅ Running build: next build
✅ Build completed successfully
✅ Creating Docker image
✅ Pushing to registry
✅ Deploying application
✅ Application started on port 3000
✅ Health check passed
```

**4.3 Verify Deployment Success**
```
Expected signs of success:
├─ Status: "Active" (green)
├─ Build Status: "Success"
├─ Deployment Status: "Healthy"
├─ Logs show: "API server listening on 3000"
└─ No crash loops in logs
```

### Step 5: Get Your Domain (5 min)

**5.1 Automatic Domain**
```
Railroad provides automatic domain:
├─ Format: https://[project-name].up.railway.app
├─ For MemoLib: https://memolib.up.railway.app (example)
├─ Automatically HTTPS (certificate included)
└─ Available immediately after deployment
```

**5.2 Custom Domain (Optional)**
```
In Railroad Dashboard:
├─ Go to: Domain
├─ Click: "Add Domain"
├─ Enter: your-custom-domain.com
├─ Add: CNAME record to your DNS
├─ Verify: DNS propagation (5-10 min)
├─ Done: Custom domain works
```

### Step 6: Verify Production Deployment (10 min)

**6.1 Test Health Endpoint**
```bash
# From terminal:
curl https://memolib.up.railway.app/api/health

# Expected response:
# {"status":"ok","timestamp":"2026-11-23T..."}
# HTTP Status: 200 OK ✅
```

**6.2 Test Login Page**
```
1. Open: https://memolib.up.railway.app
2. Expected: MemoLib login page loads
3. No errors in browser console
4. No "502 Bad Gateway" errors
```

**6.3 Test Invitation Flow**
```
1. Create test user account
2. Create test invitation
3. Accept invitation
4. Verify dossier access
5. Check logs for errors (should be ~0)
```

**6.4 Check Sentry for Errors**
```
1. Open: https://sentry.io
2. Project: MemoLib
3. Expected: 0 new errors after deployment
4. If errors: Check logs, debug, redeploy
```

**6.5 Monitor Performance**
```
In Railroad Dashboard:
├─ CPU usage: Should be < 50% at rest
├─ Memory usage: Should be < 60%
├─ Response time: Should be < 500ms
└─ Error rate: Should be < 0.1%
```

### Step 7: Setup Monitoring & Alerts (Optional, 5 min)

**7.1 Enable Sentry Integration**
```
In Railroad:
1. Go to: Integrations
2. Add: Sentry
3. Configure: Error tracking + performance monitoring
4. Expected: Real-time error alerts
```

**7.2 Enable Email Notifications**
```
In Railroad:
1. Go to: Settings → Notifications
2. Add: Your email for deployment alerts
3. Enable: "Notify on deployment failure"
4. Enable: "Notify on health check failure"
```

---

## 🔄 CI/CD PIPELINE (AUTOMATIC)

### How Updates Work After Initial Deploy

```
Your Workflow:
1. Make changes locally
2. Test locally (npm run test)
3. Commit to main: git commit
4. Push: git push origin main

GitHub Actions Automatically:
1. Clones latest main
2. Runs: npm run build
3. Runs: npm run test
4. If all pass → builds Docker image
5. Pushes to Docker registry

Railroad Automatically:
1. Detects new Docker image
2. Pulls latest image
3. Stops old container
4. Starts new container
5. Runs health check
6. If healthy → deployment complete!

Result: Your changes live in production in ~15 minutes ✅
```

### Trigger Redeployment Manually
```
If automatic redeploy doesn't trigger:

In Railroad Dashboard:
1. Go to: Deployments
2. Click: "Redeploy" on latest deployment
3. Wait: Build and deploy starts
4. Status: Shows progress in real-time
```

---

## 🆘 TROUBLESHOOTING

### Issue: Build Fails

**Symptoms:**
```
Build Status: Failed
Error: npm ERR! Could not resolve...
```

**Solutions:**
```
1. Check logs for specific error
2. Verify all dependencies in package.json
3. Check Node version (.node-version file)
4. Try locally: npm install && npm run build
5. If works locally, push changes and redeploy
```

### Issue: Deployment Healthy but App Not Responding

**Symptoms:**
```
Status: Active
But: 502 Bad Gateway or timeout
```

**Solutions:**
```
1. Check logs: railroad logs --tail
2. Verify DATABASE_URL is correct
3. Verify NEXTAUTH_SECRET is set
4. Check if database is accessible (Neon status)
5. Increase timeout in railway.toml if needed
```

### Issue: Database Connection Error

**Symptoms:**
```
Error: could not translate host name "neon.tech" to address
```

**Solutions:**
```
1. Verify DATABASE_URL in Railway variables
2. Format: postgresql://user:pass@host:5432/db?sslmode=require
3. Test locally: psql $DATABASE_URL -c "SELECT 1"
4. Check Neon status: https://status.neon.tech
5. Verify network access in Neon (allow all IPs for now)
```

### Issue: Slow Performance After Deploy

**Symptoms:**
```
Response time: > 2 seconds
CPU: > 80%
Memory: > 80%
```

**Solutions:**
```
1. Increase container resources (Memory: 1GB, CPU: 4)
2. Enable caching (Redis, response caching)
3. Optimize Next.js build (npm run analyze:bundle)
4. Check database query performance
5. Enable Sentry profiling for detailed metrics
```

---

## 📊 RAILROAD VS VERCEL COMPARISON

| Feature | Vercel | Railroad |
|---------|--------|----------|
| **Deployment Model** | Serverless | Container |
| **Cold Starts** | 10-15 seconds | None (always warm) |
| **Database Access** | Via API | Direct connection |
| **WebSocket Support** | Limited | Full |
| **Long Processes** | Max 30 seconds | Unlimited |
| **Pricing** | Per function invocation | Per container hour |
| **Learning Curve** | Easy | Medium |
| **For MemoLib** | ⚠️ Not ideal | ✅ Perfect |

---

## ✅ POST-DEPLOYMENT CHECKLIST

### After Deployment Goes Live

- [ ] Health endpoint returns 200 OK
- [ ] MemoLib homepage loads
- [ ] Login works with test account
- [ ] Invitation flow works end-to-end
- [ ] Email integration operational
- [ ] Database queries responsive
- [ ] Sentry shows 0 new errors
- [ ] Logs show no personal data
- [ ] Performance metrics normal
- [ ] Uptime monitoring configured
- [ ] Notifications configured
- [ ] Backup strategy in place
- [ ] Support contact ready

### Pilot Handoff

- [ ] Send production URL to 5 pilots
- [ ] Provide test credentials
- [ ] Provide support contact info
- [ ] Send onboarding documentation
- [ ] Monitor Sentry for pilot errors
- [ ] Log pilot feedback
- [ ] Prepare for quick hotfixes

---

## 🎓 QUICK RAILROAD COMMANDS

```bash
# Install Railroad CLI
npm install -g @railway/cli

# Login
railway login

# View project logs
railway logs --tail

# View variables
railway variables

# Set a variable
railway variables set KEY value

# Redeploy
railway redeploy

# View deployments
railway deployments

# Check status
railway status
```

---

## 🚨 CRITICAL REMINDERS

❌ **Don't forget environment variables**  
→ App won't start without DATABASE_URL and NEXTAUTH_SECRET

❌ **Don't deploy without local testing**  
→ Always run `npm run build && npm run test` first

❌ **Don't expose secrets in logs**  
→ Verify no console.log(credentials) before deploy

❌ **Don't skip health check configuration**  
→ Railroad needs to know when app is healthy

✅ **Do test invitation flow after deploy**  
→ Core feature must work in production

✅ **Do monitor logs first 24 hours**  
→ Catch issues early with pilots

✅ **Do have rollback plan ready**  
→ If critical issue: `railway redeploy` to previous version

---

## 📞 SUPPORT RESOURCES

**Railroad Official Docs:**
- Docs: https://docs.railway.app
- Docs - Next.js: https://docs.railway.app/guides/nextjs

**MemoLib Deployment Docs:**
- Main Guide: EXECUTION_PLAN_PHASES_1_TO_4.md
- Detailed Audit: AUDIT_DETAILED_FINDINGS.md
- Architecture: RAILWAY_DEPLOYMENT_CLARIFICATION.md

**GitHub Issues:**
- MemoLib Issues: https://github.com/mobby57/memoLib/issues

**Monitoring:**
- Sentry: https://sentry.io
- Railway Dashboard: https://railway.app

---

## ✅ FINAL CHECKLIST

Before notifying pilots:

- [ ] Phase 1 complete: Database migration executed
- [ ] Phase 2 complete: RGPD logging fixed
- [ ] Phase 3 complete: Deployed to Railroad (Active status)
- [ ] Phase 4 complete: Credentials sent to 5 pilots
- [ ] Health endpoint verified (200 OK)
- [ ] Login works with test account
- [ ] Invitation flow end-to-end tested
- [ ] Sentry shows no new errors
- [ ] Logs clean (no personal data)
- [ ] Support contact ready
- [ ] Documentation shared with pilots
- [ ] Monitoring active

---

## 🎯 YOU'RE READY!

Your MemoLib production deployment is now live on Railroad. 

**Next steps:**
1. ✅ Verify everything works
2. ✅ Monitor first 24 hours
3. ✅ Support pilot onboarding
4. ✅ Collect feedback
5. ✅ Plan sprint 2 improvements

**Timeline to 2+ paying pilots: 30 days** 🚀

---

*Last Updated: 2026-11-23*  
*Status: APPROVED FOR PRODUCTION*  
*Deployment Platform: Railroad*  
*Risk Level: 🟢 LOW*  
