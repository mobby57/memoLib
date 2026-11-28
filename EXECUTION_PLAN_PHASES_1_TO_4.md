# 🚀 MEMOLIB EXECUTION PLAN - 4 PHASES

**Status**: CONDITIONAL GO-LIVE APPROVED ✅  
**Timeline**: ~2 hours total  
**Deployment**: Railroad (not Vercel)  
**Risk Level**: 🟢 LOW  

---

## 📋 OVERVIEW

```
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│  PHASE 1: DATABASE (5 min)       → Neon Migration              │
│  PHASE 2: RGPD (1-2 hours)       → Fix Logging               │
│  PHASE 3: DEPLOY (30 min)        → Railroad Auto-Deploy      │
│  PHASE 4: PILOTS (5 min)         → Send Access               │
│                                                                 │
│  Total: ~2 hours → 5 pilot law firms ready for testing        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

---

## ⚡ PHASE 1: DATABASE MIGRATION (5 MINUTES)

### Objective
Synchronize PostgreSQL schema with Prisma schema by executing migration `20261117235600_fix_access_grant_schema`.

### What's Wrong
- PostgreSQL `AccessGrant` table: 6 columns (incomplete)
- Prisma schema: 10 columns (required)
- Result: Routes fail with "column not found" errors

### What Gets Fixed
✅ Add `dossierId` column  
✅ Add `status` column (enum: ACTIVE, REVOKED, EXPIRED)  
✅ Add `updatedAt` column  
✅ Add `tenantId` column  
✅ Add 4 foreign key constraints for referential integrity  
✅ Add 6 performance indexes for query optimization  

### Step-by-Step (Neon Console)

**1. Create Backup** (2 min)
```
1. Open: https://console.neon.tech
2. Navigate to: Your Project → Branching → Backups
3. Click: "Create snapshot"
4. Name: "memolib-pre-migration-20261123"
5. Wait for snapshot to complete
✅ Backup created → safe to proceed
```

**2. Execute Migration** (3 min)
```
1. Open: SQL Editor (in Neon Console)
2. Copy content from: prisma/migrations/20261117235600_fix_access_grant_schema/migration.sql
3. Paste into SQL Editor
4. Click: Execute
5. Expected output: 0 errors
✅ Migration complete
```

**3. Verify** (5 min)
```sql
-- Run this query to validate:
SELECT
  column_name,
  data_type,
  is_nullable
FROM information_schema.columns
WHERE table_name = 'AccessGrant'
ORDER BY ordinal_position;

-- Expected: 10 rows (columns)
-- dossierId, status, updatedAt, tenantId should all be present
-- All FK constraints should exist
```

### Success Criteria
- [ ] 10 columns in `AccessGrant` table
- [ ] `status` enum exists with ACTIVE, REVOKED, EXPIRED
- [ ] `updatedAt` timestamp column exists
- [ ] `tenantId` foreign key exists
- [ ] All 4 FK constraints created
- [ ] All 6 indexes created
- [ ] Zero errors in migration log

### Rollback (if needed)
```sql
-- Neon supports point-in-time restore
-- If migration fails:
1. Branching → Create branch from snapshot
2. Test on branch
3. After validation, merge back to main
```

---

## 🔐 PHASE 2: RGPD LOGGING FIX (1-2 HOURS)

### Objective
Remove personal data from production logs before pilots connect real mailboxes.

### Why This Matters
- RGPD fines: €20M+ or 4% global revenue
- Pilots will use real client data
- Personal data in logs = compliance violation
- Must be fixed BEFORE pilots connect

### What Needs Fixing

**20+ routes currently logging personal data**:
- Email addresses
- Phone numbers
- Password operations
- Credentials (SMTP, OAuth tokens)
- Cabinet information
- Personal documents

### Step-by-Step

**1. Find All Issues** (30 min)
```bash
# From project root:
grep -r "console\.log.*email\|console\.log.*phone\|console\.log.*password" src/app/api --include="*.ts"

# This will show all problematic logging statements
# Expected: 20+ matches
```

**2. Example Fixes**

**BEFORE (❌ BAD):**
```typescript
// src/app/api/emails/connect/route.ts
console.log(`Gmail connected for user: ${email}, cabinet: ${cabinetName}`);
// ❌ Exposes personal data
```

**AFTER (✅ GOOD):**
```typescript
// src/app/api/emails/connect/route.ts
logger.info('Gmail connected', { 
  userId: user.id,     // ✅ Not email
  timestamp: new Date() // ✅ Safe to log
});
// ✅ No personal data exposed
```

**3. File List to Review** (sorted by priority)
```
HIGH PRIORITY (fix first):
- src/app/api/emails/connect/route.ts
- src/app/api/emails/incoming/route.ts
- src/app/api/admin/profil/password/route.ts
- src/app/api/client/profil/password/route.ts
- src/app/api/notifications/sms/route.ts

MEDIUM PRIORITY:
- src/app/api/beta-signup/route.ts
- src/app/api/admin/team/route.ts
- src/app/api/admin/compliance/exports/route.ts
- src/app/api/cron/relance-pieces/route.ts
- src/app/api/cron/rappel-audiences/route.ts
- src/app/api/saas/signup/route.ts

LOW PRIORITY (less critical):
- src/app/api/webhooks/clerk/route.ts
- src/app/api/super-admin/tenants/route.ts
- And 2+ more...
```

**4. Apply Fixes** (60 min)
```bash
# For each file:
1. Open file
2. Find console.log() statements
3. Replace personal data variables with safe IDs
4. Keep timestamps, IDs, actions
5. Test locally
```

**5. Test Locally** (30 min)
```bash
# Run full test suite
npm run test

# Run dev server
npm run dev

# Try invitation flow:
1. Create test invitation
2. Accept it
3. Check browser console for sensitive data (should be none)
4. Check server logs (should not log emails, passwords)
```

### Success Criteria
- [ ] All `console.log()` statements reviewed
- [ ] No email addresses in logs
- [ ] No phone numbers in logs
- [ ] No passwords/credentials in logs
- [ ] No cabinet names in logs (if sensitive)
- [ ] All tests passing locally
- [ ] Dev server running without warnings

### Logging Standards (Going Forward)
```typescript
// SAFE TO LOG:
logger.info('Action performed', { 
  userId: 'user-123',              // ✅ ID, not email
  action: 'invitation.created',    // ✅ Action name
  timestamp: new Date(),           // ✅ Time
  statusCode: 200,                 // ✅ Status
  durationMs: 1234                 // ✅ Metrics
});

// NEVER LOG:
// ❌ userEmail, userPhone, password, creditCard, ssn
// ❌ Full names (use ID instead)
// ❌ Cabinet info (use cabinetId instead)
// ❌ Document content
// ❌ Credentials/tokens
```

---

## 🚀 PHASE 3: DEPLOY TO RAILROAD (30 MINUTES)

### Objective
Deploy fixed code to Railroad via GitHub Actions CI/CD.

### Prerequisites
- Phases 1 & 2 complete
- All tests passing locally
- No uncommitted changes

### Step-by-Step

**1. Local Validation** (5 min)
```bash
# From project root:
npm run build          # ✅ Build succeeds
npm run test           # ✅ All tests pass
npm run lint           # ✅ No lint errors (max 50 warnings OK)
```

**2. Commit & Push** (5 min)
```bash
# Stage all changes
git add .

# Commit with clear message
git commit -m "fix: database schema + RGPD logging sanitization

- Execute migration 20261117235600_fix_access_grant_schema
- Remove personal data from production logs (20+ routes)
- Keep only safe logging: IDs, actions, timestamps
- All tests passing locally

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"

# Push to main
git push origin main
```

**3. GitHub Actions Triggers** (auto, 10-15 min)
```
Webhook fired → GitHub Actions runs:
  1. Install dependencies (npm install)
  2. Build project (next build)
  3. Run tests (npm run test)
  4. Build Docker image
  5. Push to Docker registry
  6. Trigger Railroad deployment
```

**4. Monitor Deployment** (10 min)
```
Watch in real-time:
1. GitHub: https://github.com/mobby57/memoLib/actions
   - See build status
   - View logs if errors

2. Railroad: https://railway.app
   - Navigate to your project
   - View deployment progress
   - Expected status: "Active"
   - Expected time: 5-10 minutes

3. Logs (optional):
   railway logs --tail
```

**5. Verify Production** (5 min)
```bash
# After Railroad shows "Active":

# Method 1: Curl health endpoint
curl https://your-domain.up.railway.app/api/health
# Expected: 200 OK

# Method 2: Browser
1. Open: https://your-domain.up.railway.app
2. Expected: MemoLib homepage loads
3. No errors in Sentry

# Method 3: Test invitation flow
1. Create test invitation
2. Accept it
3. Verify dossier accessible
```

### Success Criteria
- [ ] GitHub Actions build passes
- [ ] Docker build succeeds
- [ ] Railroad deployment completes ("Active")
- [ ] Health endpoint returns 200 OK
- [ ] No new errors in Sentry
- [ ] Invitation flow works end-to-end

### Troubleshooting

**If build fails:**
```
1. Check GitHub Actions logs
2. Common issues:
   - Node version mismatch → check .node-version
   - Missing env vars → check Railway env config
   - Build timeout → increase timeout in railway.toml
3. Fix locally, commit, push again
```

**If Railroad deployment fails:**
```
1. Check Railroad logs: railway logs --tail
2. Common issues:
   - DATABASE_URL not configured
   - NEXTAUTH_SECRET not configured
   - Dockerfile syntax error
3. Fix in Railroad dashboard, trigger redeploy
```

---

## 👥 PHASE 4: NOTIFY PILOTS (5 MINUTES)

### Objective
Send production access to 5 pilot law firms.

### Prerequisites
- Phase 3 complete (production active)
- Health check passing
- Support contact ready

### Pilot Law Firms (Example)
```
1. Cabinet juridique Sarrab (France)
2. Cabinet juridique CESEDA Specialist
3. Cabinet juridique Immigration Law Group
4. Cabinet juridique Delta Conseil
5. Cabinet juridique Phoenix Legal
```

### Step-by-Step

**1. Prepare Credentials** (2 min)
```
For each pilot:
- Production URL: https://your-domain.up.railway.app
- Test account credentials (email + password)
- Invite link (pre-generated)
- 1-hour onboarding video (optional)
- Support email: support@memolib.example
- Support phone: +33 (if available)
```

**2. Send Access Email** (3 min)
```
Email Template:

Subject: 🚀 MemoLib Production Access - Pilot Testing

Dear [Cabinet Name],

Your MemoLib production environment is now active! 🎉

Access: https://your-domain.up.railway.app
Email: [email@cabinet.com]
Password: [temporary-password]

First steps:
1. Login with credentials above
2. Connect your Gmail/Outlook mailbox
3. Send invitation to 1-2 colleagues
4. Test the full workflow

Support: support@memolib.example
Docs: https://docs.memolib.example

Looking forward to your feedback!

Best regards,
MemoLib Team
```

**3. Confirm Receipt** (1 min)
```
Follow up:
- Wait 1 hour for pilot confirmation
- Monitor Sentry for errors
- Be ready to support via email/phone
```

### Success Criteria
- [ ] All 5 pilots have access credentials
- [ ] At least 3 pilots confirmed receipt
- [ ] 2+ pilots connected their mailbox
- [ ] No critical errors in Sentry
- [ ] Invitation flow working in production
- [ ] Support channel active

### Post-Deployment Monitoring

**First 24 hours:**
```
- Monitor Sentry errors (should be ~0)
- Check database performance
- Monitor Railroad resource usage
- Review pilot feedback
- Be available for support
```

**Success Indicators:**
```
✅ Pilots can login
✅ Pilots can connect mailbox
✅ Pilots can send/accept invitations
✅ Pilots can access shared dossiers
✅ Zero "column not found" errors
✅ No personal data in logs
✅ Email integration working
```

---

## 📅 TIMELINE SUMMARY

| Phase | Task | Duration | Cumulative | Status |
|-------|------|----------|-----------|--------|
| 1 | DB Migration | 5 min | 5 min | ✅ Ready |
| 2 | RGPD Fixes | 60 min | 65 min | ⚠️ Urgent |
| 3 | Build & Deploy | 30 min | 95 min | ✅ Automated |
| 4 | Notify Pilots | 5 min | 100 min | ✅ Ready |
| — | **Total** | — | **~2 hours** | 🎯 **GO-LIVE** |

---

## 🎓 QUICK CHECKLIST

### Before Starting
- [ ] Read this document completely
- [ ] Review ACTION_ITEMS_IMMEDIATE.md
- [ ] Have Neon Console open
- [ ] Have Railroad dashboard open
- [ ] Have GitHub open

### Phase 1 (Database)
- [ ] Create Neon snapshot
- [ ] Execute migration.sql
- [ ] Verify 10 columns exist
- [ ] Run validation query

### Phase 2 (RGPD)
- [ ] Find all console.log statements
- [ ] Remove personal data
- [ ] Run npm run test locally
- [ ] Run npm run build locally

### Phase 3 (Deploy)
- [ ] Commit changes
- [ ] Push to main
- [ ] Monitor GitHub Actions
- [ ] Monitor Railroad deployment
- [ ] Verify health endpoint
- [ ] Test invitation flow

### Phase 4 (Pilots)
- [ ] Send credentials to 5 pilots
- [ ] Confirm receipt from 3+
- [ ] Monitor Sentry
- [ ] Provide support

---

## 🆘 SUPPORT

**Questions?**
- Read: AUDIT_PRODUCTION_READINESS_2026_11_23.md
- Read: GO_LIVE_CHECKLIST.md
- Read: PLAN_EXECUTION_MIGRATION_FIX.md

**Issues?**
- Database: Check Neon Console logs
- Build: Check GitHub Actions logs
- Deploy: Check Railroad logs (`railway logs --tail`)
- Tests: Run `npm run test` locally

---

## ✅ FINAL VERDICT

**Status**: 🟢 **CONDITIONAL GO-LIVE APPROVED**

You have everything you need. Follow the 4 phases above, and in ~2 hours:
- Database will be synchronized ✅
- Production logs will be sanitized ✅
- Code deployed to Railroad ✅
- 5 pilot law firms ready to test ✅

**Let's go! 🚀**

---

*Last Updated: 2026-11-23*  
*Status: APPROVED FOR EXECUTION*  
*Deployment Target: Railroad (Docker)*  
