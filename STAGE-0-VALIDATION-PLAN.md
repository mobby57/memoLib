# 🚀 STAGE 0 — Validation Plan (Nov 26, 2026 - GO)

**Objectif:** Établir la base factuelle avant d'exécuter les 4 stages.

---

## ✅ P0 Blockers à fixer MAINTENANT (Build + Tests)

### 1. Build Error: STRIPE_SECRET_KEY undefined
- **Impact:** `npm run build` échoue en production
- **Cause:** Route `/api/billing/checkout` charge Stripe sans fallback
- **Fix:** Ajouter fallback gracieux si Stripe n'est pas configuré
- **Status:** 🔴 BLOCKING

### 2. Test Error: Module resolution `@/frontend/lib/services/filter-rule.service`
- **Impact:** Tests d'intégration email échouent en CI
- **Cause:** Chemin absolu `@/` mappe mal en Jest
- **Fix:** Corriger `jest.config.js` ou créer le mock
- **Status:** 🔴 BLOCKING

### 3. CI/CD Workflow YAML
- **Impact:** Pas d'erreur visible actuellement
- **Status:** ✅ OK (vérifiée au 26/11)

---

## 🎯 STAGE 0 Validation Checklist (Nov 26-Dec 31)

### A. Pilots réels confirmés ✅/❌

| Firm | Contact | Status | Revenue | Proof |
|------|---------|--------|---------|-------|
| **Firm A** | ? | Paying? | €500/mo? | Bank transfer? |
| **Firm B** | ? | Paying? | €350/mo? | Bank transfer? |
| **Firm C** | ? | Engaged? | Pilot/Trial | Named contact? |
| **Firm D** | ? | Engaged? | Pilot/Trial | Named contact? |
| **Firm E** | ? | Engaged? | Pilot/Trial | Named contact? |

**Gate:** ≥2 paying + ≥2 engaged = ✅ PASS | Otherwise = ❌ FAIL

### B. Product accuracy validé ≥85%

**Test:** Soumettre 10 vrais dossiers CESEDA aux 2 paying firms:
- MemoLib génère l'échéance
- Avocat valide ou invalide
- Accuracy = % correct / total

**Gate:** ≥85% = ✅ PASS | <85% = ❌ FAIL (pivot required)

### C. Willingness to pay ≥€400/mo

**Test:** Ask each paying firm: "Continueriez-vous à €400+/mo?"
- Firm A: Y/N
- Firm B: Y/N

**Gate:** ≥1 yes = ✅ PASS | All no = ❌ FAIL (pricing wrong)

### D. Security baseline (pre-STAGE 2)

**Minimal checks:**
- [ ] No secrets in .env.* (committed files)
- [ ] RLS enabled on PostgreSQL
- [ ] NEXTAUTH_SECRET non-trivial
- [ ] Logs don't expose userEmail

**Gate:** All ✅ = Proceed to STAGE 2 | Any ❌ = Fix before STAGE 2

---

## 🔧 Execution Roadmap

### Week 1 (Nov 26-30): Fix blockers + Gather evidence
1. **Mon 26:** Fix STRIPE & Jest paths
2. **Tue 27:** Run tests → 100% pass
3. **Wed 28-29:** Call firms A, B, C, D, E (validation calls)
4. **Fri 30:** Compile evidence

### Week 2 (Dec 1-5): Accuracy testing
1. **Mon 1:** Collect 10 real dossiers from Firm A
2. **Tue-Wed 2-3:** Upload to MemoLib, MemoLib predicts, Get firm validation
3. **Thu 4:** Accuracy calc + report
4. **Fri 5:** Decision: ≥85%? → Yes=STAGE 1 continues | No=Fix AI

### Week 3-4 (Dec 6-15): Security baseline + Willingness-to-pay
1. **Mon 6:** Complete checklist D (security)
2. **Tue-Wed 7-8:** Willingness-to-pay calls (€400+/mo?)
3. **Thu 9:** Compile stage 0 verdict
4. **Fri 10-15:** Any fixes needed before STAGE 1

---

## 📊 Success Criteria (All must be ✅)

```
STAGE 0 PASS = {
  A. ≥2 paying firms + ≥2 engaged pilots
  B. Accuracy ≥85% on 10 real dossiers
  C. ≥1 firm says "oui" to €400+/mo
  D. Security baseline: No secrets exposed, RLS on
}

If ANY = ❌ FAIL → Pivot or extend stage 0
```

---

## 🚨 If STAGE 0 Fails

| Failure | Action |
|---------|--------|
| A (pilots don't exist) | Revert to development; find 1 real firm |
| B (accuracy <85%) | Fix AI; retrain on CESEDA rules |
| C (no one pays €400+/mo) | Pivot to freemium or lower price |
| D (security issues) | Extend stage 0 by 2 weeks; fix |

---

## 📌 Owner: Agent 8 (Orchestration & Evidence)

**Deliverable by Dec 15:**
- ✅ Build passes `npm run build`
- ✅ Tests pass `npm run test:ci`
- ✅ STAGE 0 Validation Checklist signed off
- ✅ Evidence folder: Bank transfers, dossiers, call notes
- ✅ Go/No-go for STAGE 1

---

**Last Updated:** Nov 26, 2026 20:00 UTC+1
**Status:** 🚀 ACTIVE
