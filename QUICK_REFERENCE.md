# 🎯 QUICK REFERENCE - MEMOLIB GO-LIVE

**Print this or keep it open while executing!**

---

## 📋 PHASE 1: DATABASE (5 MIN)

```
1. Open: https://console.neon.tech
2. Project: Your Neon project
3. Branching → Backups → "Create snapshot"
4. Name: memolib-pre-migration-20261123
5. Wait for snapshot to complete

6. SQL Editor
7. Copy from: prisma/migrations/20261117235600_fix_access_grant_schema/migration.sql
8. Paste in SQL Editor
9. Click: Execute
10. Result: 0 errors expected ✅

11. Verify:
    SELECT COUNT(*) FROM AccessGrant;
    SELECT column_name FROM information_schema.columns 
    WHERE table_name = 'AccessGrant' ORDER BY ordinal_position;
    
    Should show: 10 columns (not 6)
```

**SUCCESS**: ✅ 10 columns, all foreign keys, all indexes

---

## 📋 PHASE 2: RGPD LOGGING (1-2 HOURS)

```bash
# Step 1: Find all issues
grep -r "console.log.*email\|console.log.*phone\|console.log.*password" src/app/api --include="*.ts"

# Step 2: For each file found, open and:
# - Remove: console.log(email), console.log(phone), etc.
# - Keep: logger.info('action', { userId: id, timestamp })
# - Remove: Personal data variables from log messages

# Key files to check:
# - src/app/api/emails/connect/route.ts
# - src/app/api/admin/profil/password/route.ts
# - src/app/api/notifications/sms/route.ts
# - src/app/api/admin/team/route.ts
# - src/app/api/saas/signup/route.ts
# - src/app/api/admin/compliance/exports/route.ts
# - src/app/api/admin/compliance/deletions/route.ts
# - src/app/api/cron/relance-pieces/route.ts
# - src/app/api/cron/rappel-audiences/route.ts
# - And 11 more...

# Step 3: Test locally
npm run test          # Must pass ✅
npm run build         # Must succeed ✅

# Step 4: Verify
grep -r "console.log.*email" src/app/api  # Should return: 0 results ✅
```

**SUCCESS**: ✅ All tests pass, no personal data in logs

---

## 📋 PHASE 3: DEPLOY (30 MIN)

```bash
# Step 1: Verify all changes committed
git status           # Should show: nothing to commit ✅

# Step 2: Commit
git add .
git commit -m "fix: database schema + RGPD logging sanitization

- Execute migration 20261117235600_fix_access_grant_schema
- Remove personal data from production logs (20+ routes)
- Keep only safe logging: IDs, actions, timestamps
- All tests passing locally

Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>"

# Step 3: Push
git push origin main

# Step 4: Monitor
# GitHub: https://github.com/mobby57/memoLib/actions
#   - Wait for "Build" action to complete (green checkmark)
#   - Should see: build, test, docker steps all pass

# Railroad: https://railway.app
#   - Go to: Your Project → Deployments
#   - Watch: Status change from "Building" → "Active"
#   - Duration: ~10-15 minutes

# Step 5: Verify
curl https://your-domain.up.railway.app/api/health
# Expected: {"status":"ok",...} HTTP 200 ✅
```

**SUCCESS**: ✅ Status "Active", Health 200 OK, No errors in Sentry

---

## 📋 PHASE 4: PILOTS (5 MIN)

```
1. Send email to 5 pilot law firms:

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

2. Monitor Sentry: https://sentry.io
   - Should show 0 new errors
   - If errors appear, debug quickly

3. Be available for support
   - Expect questions in first 2-4 hours
   - Quick response = better pilot experience
```

**SUCCESS**: ✅ 3+ pilots confirmed receipt, 2+ connected mailbox

---

## ⚡ EMERGENCY TROUBLESHOOTING

### Build Fails
```
❌ Error: npm ERR! Could not resolve...

FIX:
1. Check specific error in GitHub Actions logs
2. Try locally: npm install && npm run build
3. Push fix and redeploy
```

### Deployment Shows "Unhealthy"
```
❌ Status: Failed
   Error: Health check timeout

FIX:
1. Check Railroad logs: railway logs --tail
2. Verify DATABASE_URL is correct
3. Verify NEXTAUTH_SECRET is set
4. Check if Neon is accessible
5. Increase timeout in railway.toml if needed
```

### App Running but API Returns 500
```
❌ Error: Internal Server Error

FIX:
1. Check Sentry: https://sentry.io
2. Look at error details
3. If database: verify DATABASE_URL
4. If auth: verify NEXTAUTH_SECRET
5. Local debug: npm run dev
```

### Pilots Report "Column not found"
```
❌ Error: column "dossierId" of relation "AccessGrant" does not exist

FIX:
1. Database migration didn't execute!
2. Go back to Phase 1
3. Check Neon SQL execution results
4. Re-run migration if needed
```

---

## ✅ QUICK VERIFY CHECKLIST

**After each phase, verify:**

**Phase 1:**
- [ ] Neon snapshot created
- [ ] Migration executed (0 errors)
- [ ] 10 columns in AccessGrant verified

**Phase 2:**
- [ ] All 20+ files reviewed
- [ ] No personal data in logs
- [ ] npm run test passes
- [ ] npm run build succeeds

**Phase 3:**
- [ ] GitHub Actions build green ✅
- [ ] Railroad status "Active"
- [ ] Health endpoint 200 OK
- [ ] Sentry: 0 new errors

**Phase 4:**
- [ ] 5 emails sent with credentials
- [ ] 3+ confirmations received
- [ ] 2+ pilots connected mailbox
- [ ] Support contact ready

---

## 🎯 SUCCESS INDICATORS

You'll know it's working when:

✅ MemoLib URL loads (https://your-domain.up.railway.app)  
✅ Login page appears  
✅ Can login with test account  
✅ Can create invitation  
✅ Can accept invitation  
✅ Can see shared dossier  
✅ No "column not found" errors  
✅ No personal data in browser console logs  
✅ Sentry shows 0 errors  
✅ Pilots can test with real mailboxes  

---

## ⏱️ TIME ESTIMATES

| Phase | Min | Max | Avg |
|-------|-----|-----|-----|
| 1. Database | 5 | 10 | 5 |
| 2. RGPD | 60 | 120 | 90 |
| 3. Deploy | 20 | 40 | 30 |
| 4. Pilots | 5 | 10 | 5 |
| **TOTAL** | **90** | **180** | **130** |

**Most time spent on Phase 2 (RGPD logging)**

---

## 📱 WHAT TO HAVE READY

Before starting:
- [ ] Neon Console open in browser
- [ ] GitHub open in browser
- [ ] Railroad dashboard open in browser
- [ ] Sentry open in browser
- [ ] Terminal/VS Code ready
- [ ] This quick reference visible
- [ ] 2+ hours blocked on calendar
- [ ] Support contact email ready

---

## 🚀 GO-LIVE SIGNAL

When all 4 phases complete:

```
        ✅ DATABASE SYNCHRONIZED
        ✅ LOGGING SANITIZED
        ✅ CODE DEPLOYED
        ✅ PILOTS HAVE ACCESS
        
        🎉 MEMOLIB IS LIVE! 🎉
        
        5 pilot law firms can now begin
        real-world testing with actual data.
        
        Success metric: 2+ paying by 30 days
```

---

## 📞 HELP

**Stuck?** Read the full execution plan:  
👉 `EXECUTION_PLAN_PHASES_1_TO_4.md`

**Details?** Read the detailed audit:  
👉 `AUDIT_DETAILED_FINDINGS.md`

**Railroad help?** Read deployment guide:  
👉 `RAILROAD_DEPLOYMENT_GUIDE.md`

**GitHub Actions help?**  
👉 https://docs.github.com/en/actions

**Railroad help?**  
👉 https://docs.railway.app

---

**Print this. Use while executing. Good luck! 🚀**

