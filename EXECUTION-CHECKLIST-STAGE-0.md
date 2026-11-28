# 🚀 EXECUTION CHECKLIST — STAGE 0 (Nov 28 - Dec 15, 2026)

**Goal:** Validate pilots exist, accuracy ≥85%, willingness to pay €400+/mo, and fix P0 blockers.

---

## WEEK 1: P0 Blockers + Pilot Outreach (Nov 28-30)

### 🔧 Technical Fixes (Parallel Track)

**Task 1.1: Fix RGPD Violations (1 day)**
- [ ] Run grep scan for `console.log(email|userId|userEmail|tenant)`
- [ ] Identify 13 files with violations
- [ ] Replace with sanitized logging (use logger module)
- [ ] Re-audit: 0 violations detected
- **Owner:** Backend Dev / Security  
- **Status:** 🟡 Waiting for manual audit by user

**Task 1.2: Fix Stripe Build Error (2 hours)**
- [ ] Open `src/app/api/billing/checkout/route.ts`
- [ ] Add guard: if !STRIPE_SECRET_KEY, return 503 or skip init
- [ ] Run `npm run build` → ✅ Pass
- **Owner:** Backend Dev  
- **Status:** 🔴 Needs attention

**Task 1.3: Fix Jest Module Resolution (1 hour)**
- [ ] Check `jest.config.js` → moduleNameMapper `@/*`
- [ ] Verify path maps to `src/`
- [ ] Run `npm run test:ci` → ✅ Pass
- **Owner:** Frontend Dev / QA  
- **Status:** 🔴 Needs attention

**Deliverable by Nov 30:**
- ✅ `npm run build` passes (no Stripe error)
- ✅ `npm run test:ci` passes (no module resolution)
- ✅ 0 RGPD violations in codebase

---

### 📞 Pilot Outreach (Parallel Track)

**Task 2.1: Identify Target Cabinets (1 day)**
- [ ] List 10 target avocats specializing in droit des étrangers
  - LinkedIn search: "avocat droit étrangers" + location (Paris, Lyon, Marseille)
  - Barreau listings (barreaudeparis.org, etc.)
  - Legal forums (avocatnet.fr, etc.)
- [ ] Contact info: Email, phone, LinkedIn
- **Owner:** Sales / User  
- **Status:** 🟡 Ready

**Task 2.2: Draft Pilot Email (2 hours)**
- [ ] Template:
  ```
  Subject: MemoLib — Automation CESEDA (100% Free)
  
  Chère Maître Blanvillain,
  
  Je teste une plateforme d'IA pour avocats en droit des étrangers.
  Elle prédit automatiquement les délais CESEDA (8 packs).
  
  Essayer gratuitement: [demo link]
  Durée: 15 min demo + 1 mois pilot
  Pas de paiement demandé.
  
  Avez-vous 30 min cette semaine pour un appel?
  
  Cordialement,
  [Your name]
  ```
- **Owner:** User  
- **Status:** 🟡 Ready

**Task 2.3: Send 5 Pilot Emails (1 day)**
- [ ] Send to Maître Blanvillain + 4 high-intent contacts
- [ ] Log responses in spreadsheet:
  ```
  Contact | Firm | Email | Phone | Response | Demo Date | Interest Level
  ---
  ```
- [ ] Target: 50%+ reply rate (3 out of 5 books demo)
- **Owner:** User / Sales  
- **Status:** 🟡 Ready

**Deliverable by Nov 30:**
- ✅ 5 pilot emails sent
- ✅ 3+ demo meetings booked (Target: Dec 5-10)
- ✅ Spreadsheet: Contact tracking

---

## WEEK 2: Accuracy Validation + Willingness-to-Pay (Dec 1-5)

### 🧪 Accuracy Testing

**Task 3.1: Collect 10 Real Dossiers (1-2 days)**
- [ ] Ask firm(s) already engaged: "Can you share 10 anon CESEDA dossiers?"
- [ ] Clean/anonymize (remove PII per RGPD)
- [ ] Store in `./validation/dossiers/` folder
- [ ] Format: PDF + summary (visa type, dates, etc.)
- **Owner:** Pilot firm + User  
- **Status:** 🟡 Depends on pilot availability

**Task 3.2: Run Predictions (1 day)**
- [ ] Upload 10 dossiers to MemoLib staging
- [ ] Generate predictions for each (deadline estimates)
- [ ] Export results as JSON/CSV
- **Owner:** QA / Backend  
- **Status:** 🟡 Waiting for dossiers

**Task 3.3: Expert Validation (1 day)**
- [ ] Send predictions to firm(s) for review
- [ ] Collect: Correct/Incorrect/Uncertain per prediction
- [ ] Calculate accuracy = % Correct / 10
- [ ] Target: ≥85% accuracy
- **Owner:** Pilot firm  
- **Status:** 🟡 Waiting for expert availability

**Deliverable by Dec 5:**
- ✅ Accuracy report: X/10 correct (Target: ≥8/10 = 85%)
- ✅ Signed validation form (name + date)
- ✅ Case for testimonial: "MemoLib is [X]% accurate for CESEDA cases"

---

### 💰 Willingness-to-Pay Validation

**Task 4.1: Pricing Validation Calls (1 day)**
- [ ] Call each pilot firm (3-5 target):
  ```
  Q1: "How much time per CESEDA dossier?" → Expect: 3-5 hours
  Q2: "Your hourly rate?" → Expect: €150-300/hour
  Q3: "If MemoLib saves 2 hours, what's fair price?" → Listen
  Q4: "Would you pay €400+/month?" → Y/N
  Q5: "If included with other software, worth €100 add-on?" → Y/N
  ```
- [ ] Log responses in spreadsheet
- **Owner:** User / Sales  
- **Status:** 🟡 Ready

**Task 4.2: Proposal Sending (1 day)**
- [ ] Draft proposal for each firm:
  ```
  MEMOLIB PILOT AGREEMENT (Free → €X/mo after trial)
  
  Included:
  - 30 CESEDA predictions/month
  - Email support
  - 30-day money-back guarantee
  
  Pricing:
  - Starter (€149/mo): 1 avocat, 10 dossiers
  - Pro (€299/mo): 3 avocats, 50 dossiers
  
  Duration: 60 days pilot (then commit or cancel)
  ```
- [ ] Send to 3+ firms
- **Owner:** User / Legal  
- **Status:** 🟡 Ready

**Deliverable by Dec 5:**
- ✅ Pricing validation spreadsheet (Q1-Q5 answers)
- ✅ ≥50% say "Yes" to €400+/month → ✅ Pricing power exists
- ✅ 1+ signed pilot agreement (even at €0 for trial period)

---

## WEEK 3: Security Baseline + Legal (Dec 6-15)

### 🔐 Security Checklist

**Task 5.1: RLS Audit (1 day)**
- [ ] Check PostgreSQL row-level security (RLS)
  - [ ] Each tenant table has RLS policy
  - [ ] Queries filtered by `tenantId` automatically
  - [ ] Test: User A cannot see User B's data
- [ ] Run SQL audit:
  ```sql
  SELECT tablename FROM pg_tables 
  WHERE schemaname='public' 
  AND EXISTS (SELECT 1 FROM pg_policies WHERE pg_policies.tablename=pg_tables.tablename);
  ```
- [ ] Goal: All sensitive tables have RLS enabled
- **Owner:** Backend / Database  
- **Status:** 🔴 Needs verification

**Task 5.2: Encryption Audit (1 day)**
- [ ] Check ENCRYPTION_MASTER_KEY in .env.local ✅
- [ ] Verify sensitive fields in Prisma schema use `@db.Encrypted`
  - userEmail ✅
  - phoneNumber ✅
  - Any other PII?
- [ ] Run test: Decrypt/encrypt cycle works
- **Owner:** Backend / Security  
- **Status:** 🟡 Likely done

**Task 5.3: Logs Audit (1 day)**
- [ ] Re-run RGPD violation scan (Task 1.1 outcome)
- [ ] Check error tracking (Sentry, etc.) doesn't log PII
- [ ] Review API error responses (no stack traces in production)
- **Owner:** Backend / Security  
- **Status:** 🟡 Depends on Task 1.1

**Deliverable by Dec 15:**
- ✅ RLS enabled on 100% of sensitive tables
- ✅ 0 RGPD violations (logs clean)
- ✅ Encryption key management documented

---

### ⚖️ Legal Baseline

**Task 6.1: Pages Légales (1 day)**
- [ ] Create/review:
  - [ ] Conditions Générales (CGU) + link to DPA
  - [ ] Politique de Confidentialité (CNIL template)
  - [ ] Mentions Légales (Company, contact, hosting)
- [ ] Add RGPD disclaimer:
  ```
  "MemoLib collecte les données suivantes: email, dossiers uploadés.
  Nous ne les partageons jamais avec tiers.
  Vous pouvez demander suppression via support@memolib.space"
  ```
- **Owner:** Legal / User  
- **Status:** 🟡 Ready

**Task 6.2: DPA Signatures (1-2 days)**
- [ ] Send Data Processing Agreement (DPA) to pilot firms
- [ ] Collect signatures (digital OK)
- [ ] Store in `./contracts/` folder (confidential)
- **Owner:** Legal / User  
- **Status:** 🟡 Ready (requires template)

**Task 6.3: APP Registration (Optional) (1 day)**
- [ ] Register MemoLib with Agence pour la Protection des Programmes
  - Forms: https://www.app.asso.fr/
  - Cost: €100-500
  - Timeline: 2-4 weeks
- [ ] Purpose: Legal protection of your code/algorithm
- **Owner:** Legal / User  
- **Status:** ⏸️ Optional for STAGE 0 (nice-to-have)

**Deliverable by Dec 15:**
- ✅ CGU + Privacy Policy live on website
- ✅ DPA signed by ≥1 pilot firm
- ⏸️ APP registration submitted (if pursuing)

---

## STAGE 0 VERDICT (Dec 15, 2026)

### ✅ PASS Criteria (All Required)

```
[ ] A. Pilots Confirmed:
    [ ] ≥2 paying firms (€250+/mo) OR
    [ ] ≥3 engaged pilots with signed LOI

[ ] B. Accuracy Proven:
    [ ] 85%+ on 10 real dossiers
    [ ] Expert validation signed

[ ] C. Willingness-to-Pay:
    [ ] ≥50% of pilots say "Yes" to €400+/month

[ ] D. Security Baseline:
    [ ] 0 RGPD violations (logs clean)
    [ ] RLS enabled on all sensitive tables
    [ ] Legal pages live
    [ ] DPA signed by ≥1 firm

[ ] E. Build Status:
    [ ] npm run build ✅ passes
    [ ] npm run test:ci ✅ passes
```

**If ALL checked:** ✅ **STAGE 0 PASS** → Launch STAGE 1 (SaaS)

### ❌ FAIL / EXTEND Scenarios

| Scenario | Action | Timeline |
|----------|--------|----------|
| **A fails** (no pilots) | Extend to Jan 15; more outreach | +2 weeks |
| **B fails** (<85% accuracy) | Fix AI/rules; retest | +2-4 weeks |
| **C fails** (<50% willing €400+) | Reduce price to €199; re-test | +1 week |
| **D fails** (RGPD violations remain) | Fix immediately; cannot proceed | Blocking |
| **E fails** (build/tests broken) | Fix immediately; cannot proceed | Blocking |

---

## RESOURCE ALLOCATION

```
Task Owner Assignments:
├─ Backend Dev: Task 1.2, 1.3, 5.1, 5.2
├─ QA/Testing: Task 1.1, 3.2, 3.3
├─ User/Sales: Task 2.1-2.3, 4.1-4.2
├─ Legal: Task 6.1-6.3
└─ Orchestration (You): Tasks 1-6 oversight + reporting
```

---

## WEEKLY STANDUP TEMPLATE

**Every Friday (Nov 28, Dec 5, Dec 12):**

```
STAGE 0 — Week N Status Report
===============================

✅ Completed:
- [ ] Task 1.1: RGPD violations: X found, Y fixed
- [ ] Task 2.3: Emails sent to 5 firms, Z replies received
- ...

🟡 In Progress:
- [ ] Task 3.2: Collecting dossiers (2/10 received)
- ...

🔴 Blocked:
- [ ] Task 3.1: Waiting for firm to provide dossiers (ETA: Dec 2)
- ...

📊 Key Metrics:
- Pilot demo bookings: 3 scheduled (Dec 5-10)
- Accuracy validation: 10 dossiers pending (ETA: Dec 7)
- Build status: ✅ Passing (since Nov 29)

🎯 Next Week Priority:
- Complete accuracy testing
- Finalize pricing validation
- Prepare STAGE 0 verdict (Dec 15)
```

---

## DECISION MILESTONES

```
Nov 28 — P0 Blockers Status
├─ If all pass ✅ → Ready for pilots
└─ If any fail ❌ → Delay pilot launch 3-5 days

Nov 30 — Pilot Outreach Complete
├─ If 3+ demos booked ✅ → On track
└─ If <3 demos ⚠️ → Extend outreach list

Dec 5 — Accuracy + Willingness-to-Pay
├─ If both ≥pass ✅ → Strong signal
├─ If one fails ⚠️ → Pivot or extend testing
└─ If both fail ❌ → Major product issue

Dec 15 — STAGE 0 VERDICT
├─ All criteria pass ✅ → GO STAGE 1 (SaaS Launch Jan)
├─ Minor issues ⚠️ → Extend 2-4 weeks (fix + retest)
└─ Major blocker ❌ → Pivot, shutdown, or reassess
```

---

## SUCCESS STORY (Target)

By Dec 15, 2026, you should be able to tell:

> "We validated MemoLib with 3 real cabinets. 
> On 10 anonymized CESEDA cases, we achieved 87% accuracy. 
> When asked 'Would you pay €400+/month?', 2 out of 3 said yes.
> Our security baseline is solid: 0 RGPD violations, RLS enforced.
> We're launching SaaS in January with Maître Blanvillain as first customer."

That's not just a plan—that's **proof**.

---

**Document Owner:** Agent 8 (Orchestration & Evidence)  
**Last Updated:** Nov 28, 2026  
**Status:** 🚀 ACTIVE — Ready for execution
