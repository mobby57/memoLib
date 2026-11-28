# 💰 STRATÉGIE DE MONÉTISATION MEMOLIB
**Auteur:** Strategic Planning Agent  
**Date:** Nov 28, 2026  
**Horizon:** 2 ans (2026-2028)

---

## I. ANALYSE DU MARCHÉ & POSITIONNEMENT

### A. Concurrence & Différenciation

#### Concurrents Directs (Droit des Étrangers)

| Produit | Spécialité | Modèle | Pricing | Force | Faiblesse |
|---------|-----------|--------|---------|-------|-----------|
| **Replick** | IA généraliste + droit étrangers | SaaS | €X/mo (?)  | Généraliste | Pas spécialisé CESEDA |
| **JustiXia** | Génération lettres recours OQTF | SaaS | €X/mo (?) | Génération rapide (30s) | Pas workflow complet |
| **MemoLib (YOU)** | CESEDA 8-packs + workflow avocat+client | SaaS | €149-€499/mo | Spécialisation extrême | Pas encore d'adoption |

#### Concurrents Indirects (IA Juridique Générale)

- **Doctrine** (Lexis Nexis) : €400-1000+/mo, recherche + analyse
- **DIXOO, A/Lex, Plaidoria** : Modèles similaires, couvrent tous les domaines
- **AVOCAT+ (CNB)** : Lancé Oct 2026, free/subsidized, 10 assistants spécialisés

#### Votre Moat (What They Can't Copy)

```
AVOCAT+ covers 50 métiers → shallow
Your 8 CESEDA packs → deep specialization

If you prove:
1. 85%+ accuracy on CESEDA dossiers
2. Saves avocats 5-10h/dossier
3. €400+/mo willingness to pay

Then: You become the standard for droit des étrangers
      (even if AVOCAT+ has modules too)
```

### B. Market Sizing

**Total Addressable Market (TAM):**
- **Avocats en droit des étrangers en France:** ~600-800 (niche)
- **Average cabinet size:** 2-4 avocats
- **Total revenue potential (100% penetration):** 
  - 700 avocats × €300/mo average = **€2.5M/year ARR**

**Serviceable Addressable Market (SAM):**
- **Early adopters (2027-2028):** 50-100 avocats
- **Realistic revenue (20% market):** 
  - 50 avocats × 2 cabinets × €300/mo = **€300K/year ARR**

**Serviceable Obtainable Market (SOM):**
- **Year 1 (Q4 2026-Q4 2027):** 10 cabinets
- **Revenue:** €30-50K ARR
- **Path:** Pilot → SaaS → Licensing deals

---

## II. MODÈLES DE MONÉTISATION

### Model 1: Hybrid Usage-Based Pricing (SaaS) — 85% Revenue

**The Strategic Insight:**
You don't want a fixed subscription. Here's why:

```
Scenario A: Fixed €299/mo (Old Model)
├─ Avocat creates 50 dossiers/month
├─ Each dossier generates €1,500 revenue (his billing)
├─ Total revenue for avocat: €75,000
├─ You earn: €299 × 12 = €3,588/year
└─ Your share: 4.8% of the value you create ❌

Scenario B: Hybrid €99/mo + €20/dossier (New Model)
├─ Avocat creates 50 dossiers/month
├─ Base fee: €99/mo covers infrastructure + support
├─ Usage: 50 × €20/dossier = €1,000/mo
├─ Total you earn: €1,099/mo = €13,188/year
└─ Your share: 17.6% of the value you create ✅

🎯 Difference: €13,188 vs €3,588 = 3.7x MORE revenue
```

**The Architecture (Using Stripe Metering):**

```
┌──────────────────────────────────────────────────────────────┐
│                    MEMOLIB HYBRID PRICING                    │
├──────────────────────────────────────────────────────────────┤
│                                                               │
│ 🏗️ BASE SUBSCRIPTION                                         │
│ ├─ Price: €99/mo                                             │
│ ├─ Includes: Infrastructure, support, portal, 1 user        │
│ ├─ What avocat pays for: "Even if I have 0 dossiers"        │
│ └─ Your cost covered: Servers, security, RGPD compliance    │
│                                                               │
│ 📊 USAGE FEES (Metered Billing)                              │
│ ├─ Metric: Dossiers created & moved to EN_COURS status      │
│ ├─ Price: €20/dossier (Stripe metered)                       │
│ ├─ Billed: Monthly at end (Stripe adds to subscription)     │
│ ├─ Triggered: When dossier status = EN_COURS                │
│ └─ Avocats can track: Dashboard shows "X dossiers, €X cost"  │
│                                                               │
│ 💎 TIERS (Optional upgrades on base)                         │
│ ├─ Tier 1 (€99): 1 user, basic portal                       │
│ ├─ Tier 2 (€199): 3 users, advanced workflows               │
│ └─ Tier 3 (€499): Unlimited users, white-label, support     │
│                                                               │
│ Note: Usage fee (€20/dossier) is SAME across all tiers      │
│       Base subscription is what changes.                     │
│                                                               │
└──────────────────────────────────────────────────────────────┘
```

**How Stripe Metering Works (Technical):**

```python
# When dossier status changes to EN_COURS:
stripe.SubscriptionItem.create_usage_record(
    subscription_item_id=customer.subscription_item_id,
    quantity=1,  # +1 dossier
    action='increment'
)

# Stripe automatically:
# 1. Tracks the quantity increment
# 2. At month-end: Sends invoice
#    - €99 (base) + (50 × €20) = €1,099
# 3. Customer sees itemized breakdown
#    "Base subscription: €99"
#    "Dossiers (50 × €20): €1,000"
#    "Total: €1,099"
```

**Pricing Tiers (Recommended):**

```
┌──────────────────────────────────────────┐
│ STARTER (€99/mo + €20/dossier)           │
├──────────────────────────────────────────┤
│ • 1 avocat user                          │
│ • Email support (24h SLA)                │
│ • Basic portal (client upload)           │
│ • 1000 API requests/month                │
│ Ideal for: Solo practitioners            │
│ Actual MRR (50 dossiers): €1,099/mo      │
└──────────────────────────────────────────┘

┌──────────────────────────────────────────┐
│ PROFESSIONAL (€199/mo + €20/dossier)     │
├──────────────────────────────────────────┤
│ • 3 avocat users                         │
│ • Priority support (Slack + email)       │
│ • Advanced workflows (custom steps)      │
│ • 10,000 API requests/month              │
│ • Calendar sync (Outlook, Google)        │
│ Ideal for: Medium cabinets (3-5 avocats) │
│ Actual MRR (50 dossiers): €1,199/mo      │
└──────────────────────────────────────────┘

┌──────────────────────────────────────────┐
│ ENTERPRISE (€499/mo + €20/dossier)       │
├──────────────────────────────────────────┤
│ • Unlimited avocat users                 │
│ • 24/7 phone + Slack support             │
│ • White-label (custom domain + branding) │
│ • Custom integrations (CRM, Notion)      │
│ • Unlimited API requests                 │
│ • Dedicated account manager              │
│ • SLA: 99.9% uptime guarantee            │
│ Ideal for: Large networks (10+ avocats)  │
│ Actual MRR (100 dossiers): €2,499/mo     │
└──────────────────────────────────────────┘
```

**Unit Economics (Per Cabinet with Usage):**
- **Customer Acquisition Cost (CAC):** €500 (direct outreach, demo, trial)
- **Monthly Revenue per Customer (MRR):** €350-1,100 (€99-499 base + 20-100 dossiers × €20)
  - Solo practitioner: €99 + (20 × €20) = €499/mo
  - Medium cabinet: €199 + (50 × €20) = €1,199/mo
  - Large network: €499 + (100 × €20) = €2,499/mo
- **Payback Period:** 1 month ✅ (even faster!)
- **Lifetime Value (LTV, 36mo, 50 dossiers avg):** €42,000 (€1,100 × 36 months)
- **LTV:CAC Ratio:** 84:1 ✅ (exceptional, target >3:1)

**Why This Works:**

| Metric | Fixed €299/mo | Hybrid €99 + €20/dossier |
|--------|---------------|--------------------------|
| Avocat with 20 dossiers/mo | €299 | €499 |
| Avocat with 50 dossiers/mo | €299 | €1,099 |
| Avocat with 100 dossiers/mo | €299 | €2,099 |
| **Your annual revenue (20 customers, 50 avg dossiers)** | **€71,760** | **€263,760** |
| **Your annual revenue (20 customers, 100 avg dossiers)** | **€71,760** | **€503,760** |

🎯 **If your platform unlocks 50-100 dossiers/month per avocat, the hybrid model is 3.6-7x more valuable.**

### Model 2: Licensing & Consulting — 15% Revenue

**B2B2C: License MemoLib Engine to Legal Tech Vendors**

```
Who: Other legal platforms (LawTech, CRM legal, doc management)
What: Access MemoLib CESEDA prediction engine via API
How: 
  - Price: €0.50 per prediction (or €500-5K/month quota)
  - Avtavocats using vendor = Vendor gets MemoLib prediction
  - Vendor's customer pays their platform
  - You earn per-usage fee

Example:
  - Doctrine.fr integrates MemoLib
  - Doctrine user asks for CESEDA deadline
  - Doctrine calls MemoLib API → €0.50 cost
  - Doctrine bills customer (or absorbs as feature)
  - You earn €0.50 per use

Target: 3-5 licensing deals by Q2 2027
Expected volume: 500-2000 predictions/month per vendor
Revenue per vendor: €250-1000/mo × 3-5 vendors = €750-5000/mo
```

**B2B: Consulting & Professional Services**

```
Who: Cabinets adopting MemoLib (custom workflows, training)
What: Implementation, training, process design
Services:
  1. Workflow customization: €500-€1000/engagement
  2. Integration (CRM, Calendly, Gmail sync): €1-5K per integration
  3. Training sessions: €300/hour (remote) or €500/hour (on-site)
  4. Data migration (from legacy system): €1-3K per cabinet
  5. Legal process audit & optimization: €2-5K per cabinet

Target: 2-3 consulting engagements per month (avg)
Revenue: €3-8K/month ongoing
```

### Model 3: Freemium / Free Trial — 15% Revenue (Acquisition)

**Strategy:**
- **Free tier:** 5 dossiers/month (forever), read-only results
- **14-day Pro trial:** Full features, no credit card
- **Conversion target:** 15-20% of trial users → paid

**Purpose:** 
- Acquisition funnel (not main revenue)
- Proof that pilots work
- Testimonials & case studies

---

## III. REVENUE PROJECTIONS (4-QUARTER MODEL)

### Year 1: Q4 2026 - Q3 2027 (With Hybrid Usage-Based Pricing)

```
PHASE 1: Validation (Nov-Dec 2026)
├─ Customers: 2-3 pilots (free/discount)
├─ Avg dossiers/customer: 20-30/month (pilot volume)
├─ ARR: €0 (pilots)
├─ MRR: €0
└─ Focus: Accuracy ≥85%, testimonials, usage patterns

PHASE 2: SaaS Launch (Jan-Mar 2027)
├─ Customers: 5 paying (mix of Starter/Professional)
├─ Avg dossiers/customer: 30-40/month
├─ Subscription revenue: 5 × €150 avg base = €750/mo
├─ Usage revenue (metered): 5 × 35 × €20 = €3,500/mo
├─ Total SaaS MRR: €4,250/mo
├─ Licensing: €500/mo (1 vendor pilot)
├─ Consulting: €1,000/mo
├─ Total Monthly: €5,750/mo
└─ ARR (annualized): €69K

PHASE 3: Growth (Apr-Sep 2027)
├─ Customers: 20 paying (5 → 20 net new)
├─ Avg dossiers/customer: 45-60/month (adoption curve)
├─ Subscription revenue: 20 × €200 avg base = €4,000/mo
├─ Usage revenue (metered): 20 × 50 × €20 = €20,000/mo
├─ Total SaaS MRR: €24,000/mo
├─ Licensing deals: 3 vendors × €1,000/mo = €3,000/mo
├─ Consulting: €4,000/mo
├─ Total Monthly: €31,000/mo
└─ ARR (annualized): €372K

PHASE 4: Scaling (Oct-Dec 2027)
├─ Customers: 35-40 paying
├─ Avg dossiers/customer: 60-80/month (mature usage)
├─ Subscription revenue: 38 × €250 avg base = €9,500/mo
├─ Usage revenue (metered): 38 × 65 × €20 = €49,400/mo
├─ Total SaaS MRR: €58,900/mo
├─ Licensing: 4 vendors × €1,000/mo = €4,000/mo
├─ Consulting: €6,000/mo
├─ Total Monthly: €68,900/mo
└─ Annual Run Rate: €826K
```

**Key Assumptions (Hybrid Model):**
- **Base subscription:** €99-499/mo (depends on tier chosen)
- **Average base price (across all customers):** €150-250/mo
- **Usage fee:** €20 per dossier (triggered when status = EN_COURS)
- **Average dossiers per customer per month:** 30 → 50 → 65 (adoption curve)
- **CAC decreases:** €500 → €300 by Q3 2027 (referrals, case studies)
- **Churn rate:** 5% per quarter (high retention, legal industry sticky)
- **Net expansion:** 15% (customers increase dossier volume as they trust the tool)
- **Usage variance:** 20-100 dossiers/month depending on cabinet size and specialty

---

## IV. ACQUISITION CHANNELS

### Channel 1: Direct Outreach (Highest ROI)

```
Who: Avocats en droit des étrangers (LinkedIn, barreaux)
Cost: €0 (your time)
Timeline: 1-3 months (from outreach to signed)
Target: 5-10 cabinets in Q4 2026-Q1 2027
Conversion: 25-35% (high intent, niche, hybrid pricing reduces friction)
ARR per customer: €1,200-1,500 (vs €300-600 with fixed pricing)
Pitch: "€99/mo + €20/dossier. You only pay for what you use."
```

**Execution (Updated for Hybrid Pricing):**
1. Build list of 50 target cabinets (LinkedIn + Barreau listings)
2. Personal email: "Tried MemoLib? Saves 5h/dossier. €99/mo + €20/dossier."
3. Book 30-min demo (show hybrid pricing model)
4. Send proposal: "Starter €99 + €20/dossier, with 10-free-dossier trial"
5. Close in 1-2 weeks (lower barrier, pay-as-you-go reduces decision anxiety)

**Why Hybrid Pricing Improves Conversion:**
- Lower entry price (€99/mo vs €299/mo) → less objection
- Usage-based feels "fair" (you're aligned, not selling feature bloat)
- Trials become powerful (10 free dossiers = €200 value, no risk)
- Early-stage pilots are cheaper to serve (lower usage, lower CAC)

### Channel 2: Content & Authority (Medium ROI, Long-term)

```
Who: Avocats passive (search engines, blogs)
Cost: €500-2000/month (freelance content, ad spend)
Timeline: 6-12 months (SEO, word-of-mouth)
Target: 3-5 cabinets in Q2-Q3 2027
Conversion: 5-10% (low intent, education)
```

**Tactics:**
- Blog: "5 Steps to Automate CESEDA Deadlines" (SEO: "droit étrangers IA")
- LinkedIn articles: Thought leadership on legal automation
- Podcast: "LegalTech for Droit des Étrangers" (interview format)
- Speaking: RDV Transformations du Droit (Oct 2026 onwards)

### Channel 3: Partnerships (Variable ROI)

```
Who: Other legal tech, barreau associations, legal clinics
Cost: €0-5000 (revenue share or flat deal)
Timeline: 3-6 months (partnership negotiation)
Target: 2-5 customers per partner
Conversion: 15-25% (medium intent, trusted endorsement)
```

**Examples:**
- **Doctrine.fr:** "Here's a referral link to MemoLib for your users"
- **Barreau de Paris:** "Free pilot for your droit des étrangers section"
- **Legal clinics (LSO, Medial):** "Bundle MemoLib with your services"

### Channel 4: Freemium/Trial (Lowest ROI, High Volume)

```
Who: Anyone (land page visitors)
Cost: €1000-5000/month (Google Ads, LinkedIn)
Timeline: Immediate (activation on sign-up)
Target: 20-50 trial signups/month → 3-5 conversions/month
Conversion: 15% (requires compelling onboarding)
ARR per customer: €300
```

---

## V. PRICING STRATEGY & WILLINGNESS TO PAY

### Pricing Validation (Q4 2026 — Nov 28-30)

**Survey 5-10 target avocats (Nov 28-30, during pilots outreach):**

```
Question 1: "How much time does one CESEDA dossier take?"
Typical answer: 3-5 hours (deadline research, risk assessment, documentation)
Expert answer: 1-2 hours (highly efficient with templates)

Question 2: "How much is your hourly billing rate?"
Typical answer: €150-300/hour
Assumption for ROI: Use €200/hour as baseline

Question 3: "If MemoLib saves you 2.5 hours per dossier, 
            what's the value per dossier?"
Calculation: 2.5 hours × €200/hour = €500/dossier value created
Your fee: €20/dossier
Avocat's ROI: (€500 - €20) / €20 = 24x return ✅ (excellent)

Question 4 (Critical): "Would you pay €99/mo + €20 per dossier?"
Scenario A: "I do 20 dossiers/month"
  → €99 + (20 × €20) = €499/mo
  → ROI: (20 × €500) / €499 = 20x return ✅
  → Avocat thinks: "Better than fixed €299, more transparent"

Scenario B: "I do 50 dossiers/month"
  → €99 + (50 × €20) = €1,099/mo
  → ROI: (50 × €500) / €1,099 = 23x return ✅
  → Avocat thinks: "Even at 50 dossiers, I'm only paying 2% of value"

Expected response distribution:
├─ 70-80% say YES to hybrid model (vs 50% for fixed)
├─ 60% say "Hybrid is better than fixed €299/mo"
├─ 50% say "I'd pay €400+/mo if fixed, but I like pay-per-use"
└─ Conclusion: Hybrid pricing has 30-40% better adoption
```

**Why Hybrid Pricing Wins the Pitch:**

```
OLD PITCH (Fixed Subscription):
  "€299/month, unlimited dossiers"
  Avocat hesitation: "What if I only have 10 dossiers? €299 feels expensive."
  Risk: Price resistance, low adoption, feature underutilization

NEW PITCH (Hybrid Usage-Based):
  "€99/month infrastructure + €20 per dossier"
  Avocat relief: "I pay for what I use. Even if I have 1 dossier, 
                 it only costs €119 instead of €299. Fair and transparent."
  Benefit: Lower barrier to entry + scales naturally
  
  "If you do 50 dossiers/month, that's €1,099/month.
   Each dossier is worth €500+ to you (5h × €200/h).
   I'm taking just 4% of the value you create.
   It's a partnership: I win when you win."
  
  Adoption: Higher (feels aligned, not "expensive tool tax")
  Lock-in: Higher (every dossier = recurring revenue, natural habit)
```

**Pricing Ladder (Final):**
- **Starter €99/mo + €20/dossier:** Solo practitioners (1 user, email support)
- **Professional €199/mo + €20/dossier:** Medium cabinets (3 users, Slack support)
- **Enterprise €499/mo + €20/dossier:** Large networks (unlimited, 24/7, white-label)

**Add-on Pricing:**
- **Consulting/Integration:** €500-€2000 per engagement
- **Licensing (per prediction):** €0.50 or €500-5K/mo for vendors

---

## VI. UNIT ECONOMICS & MARGINS

### Revenue Model (Hybrid Pricing)

```
                          Year 1    Year 2    Year 3
Customers                   20       50       100
├─ Starter (€99 base)       10        15        20
├─ Professional (€199)       8        25        50
└─ Enterprise (€499)         2        10        30

Base Subscription MRR    €3,800    €10,500   €19,500
├─ Starter (€99)         €990      €1,485    €1,980
├─ Professional (€199)   €1,592    €4,975    €9,950
└─ Enterprise (€499)     €998      €4,990    €14,970

Usage Revenue (Metered) €20,000   €55,000   €120,000
├─ Assumption: Avg 50/mo dossiers × €20
├─ Year 1: 20 customers × 50 × €20 = €20K
├─ Year 2: 50 customers × 55 × €20 = €55K
└─ Year 3: 100 customers × 60 × €20 = €120K

Licensing & Consulting  €2,000    €6,000    €12,000
├─ 3 vendor licenses @ €1K/mo each
├─ 2-3 consulting engagements/month
└─ Scales with customer success

Total MRR              €25,800   €71,500   €151,500
Annual ARR             €309,600  €858,000  €1,818,000

Growth Rate            -          178%       112%
```

**Unit Economics Comparison:**

| Metric | Old Fixed Model | New Hybrid Model | Improvement |
|--------|-----------------|-----------------|-------------|
| **Year 1 Subscription MRR** | €5,000 | €3,800 | (base lower) |
| **Year 1 Total MRR** | €7,500 | €25,800 | +244% |
| **Year 1 ARR** | €90,000 | €309,600 | +244% |
| **Year 2 ARR** | €228,000 | €858,000 | +276% |
| **LTV:CAC (20 customers, 36mo)** | 18:1 | 84:1 | +366% |
| **Payback Period** | 2 months | 1 month | -50% |

**Why the Delta?**
- Fixed model assumes 0 usage scaling (avocat pays same if 1 dossier or 100 dossiers)
- Hybrid model captures value at each dossier (€20 × 50-100 = €1,000-2,000/mo per customer)
- Usage scales naturally with avocat's business growth → he doesn't feel "upsell", just pays for value

### Cost Structure (SaaS with Hybrid Pricing)

```
Costs (Monthly Average)
├─ Infrastructure (Render/Vercel): €500 → €2,000 (scales with API calls)
├─ Payment processing (Stripe 2.9% + €0.30/txn): €750 → €2,000
├─ Support (1 person FT): €0 → €2,500 (from Q2 2027)
├─ Marketing: €500 → €1,500 (content, outreach)
├─ Legal/Compliance: €200 → €500
├─ Tools (GitHub, Sentry, monitoring): €300 → €500
└─ Total OpEx: €2,750 → €9,000/mo

Year 1 Gross Margin: (€25,800 × 12 - €4,000 × 12) / (€25,800 × 12) = 81.4% ✅
Year 2 Gross Margin: (€71,500 × 12 - €6,500 × 12) / (€71,500 × 12) = 90.9% ✅
Year 3 Gross Margin: (€151,500 × 12 - €9,000 × 12) / (€151,500 × 12) = 94.1% ✅
```

**Profitability Timeline (Hybrid Model):**
- **Break-even:** Month 5 (Q1 2027) with just 5 customers at €1,100/mo each
  - Cost: €4,000/mo
  - Revenue: 5 × (€200 base + 50 × €20 usage) = €5,000/mo
- **Profitability:** Month 12 (Q4 2026-Q4 2027) with 20+ customers
  - Cost: €5,000/mo
  - Revenue: 20 × €1,100 = €22,000/mo
  - Profit: €17,000/mo ✅
- **Target:** €50K+ annual profit by end of Year 1

**Key Insight:** Hybrid pricing breaks even 1-2 months FASTER than fixed pricing because:
- Each customer generates 2-3x more revenue (base + usage)
- Avocats scale dossiers naturally → you share in their growth
- No need to "upsell" (they just use more)

---

## VII. GROWTH TARGETS & MILESTONES

### Milestone 1: Product-Market Fit (By Feb 2027)
- ✅ 85%+ accuracy proven on real dossiers (10 test cases)
- ✅ 2-3 paying pilots at hybrid pricing (€500-1,000/mo each)
- ✅ NPS ≥50 (customer satisfaction)
- ✅ Churn ≤5% per month
- ✅ Usage growing (pilots adopting more dossiers month-to-month)

### Milestone 2: Traction (By Jun 2027)
- ✅ 20 paying customers (mix of tiers)
- ✅ €24K MRR (€3,800 base + €20K usage)
- ✅ 2 licensing deals signed (vendors using API)
- ✅ Featured in legal industry publication
- ✅ 50+ average dossiers per customer per month (adoption)

### Milestone 3: Scaling (By Dec 2027)
- ✅ 35-40 paying customers
- ✅ €58.9K MRR (€9,500 base + €49,400 usage)
- ✅ €706K ARR (annualized)
- ✅ Profitability achieved (€17K+ monthly profit)
- ✅ 3-4 licensing vendors, 10+ consulting deals
- ✅ Funded (or bootstrapped profitably)

### Milestone 4: Expansion (2028+)
- ✅ 100+ customers in France
- ✅ €151K MRR (€19,500 base + €120K usage)
- ✅ European launch (Germany, Belgium, Switzerland)
- ✅ Series A fundraise (if pursuing growth)
- ✅ Industry recognition (award, speaking gigs, media)

---

## VIII. FUNDING & CAPITAL REQUIREMENTS

### Bootstrap Path (Preferred)

```
If you can survive on €2000/month personal expenses:
├─ Month 1-6: Use personal savings / day job income
├─ Month 6-12: First 5 customers cover OpEx + salary (€1,500/mo)
├─ Month 12-18: Profitability reached (€20K+ profit/month)
└─ Outcome: Lifestyle business (€50-100K/year personal income)

Requires: Discipline, slow growth, but 100% ownership
```

### Funding Path (If You Want to Accelerate)

```
Series Pre-A (Q2 2027): €250-500K
├─ Use: Marketing, Sales team, Product development
├─ Target investors: Legal tech funds, early-stage VCs
├─ Pitch: "€100K ARR, 20 customers, 70% margin, niche moat"
├─ Ask: €300K for 20% equity
├─ Burn: 18-24 months runway

Series A (Q4 2027): €1-2M (if SOM proven)
├─ Use: European expansion, product, sales team
├─ Valuation: €15-25M (based on ARR and growth)
└─ Outcome: Professional team, faster growth

Risk: Dilution (you own ~32% after seed + Series A)
```

**Recommendation:** 
- **Year 1:** Bootstrap. Prove pilots work.
- **Year 2:** Seek pre-seed if MRR >€5K and growth rate >20%/month.
- **Year 3:** Series A only if TAM expansion (new markets/verticals).

---

## IX. RISK MITIGATION

### Risk 1: "No One Wants to Pay"
**Mitigation:**
- Validate pricing in Q4 2026 (survey 10 avocats)
- Start with freemium (5 free dossiers) to reduce friction
- If <30% convert, pivot to lower pricing (€49/mo) or licensing-only

### Risk 2: "Accuracy Never Reaches 85%"
**Mitigation:**
- Test on 10 real dossiers by Dec 2026
- If <85%, improve AI/rules engine (Q1 2027, +1 month delay)
- If still <85%, pivot to "assistant" (not prediction) mode (€99/mo)

### Risk 3: "AVOCAT+ Kills Our Market"
**Mitigation:**
- **You:** Deep specialization (8 CESEDA packs)
- **Them:** Shallow breadth (50 métiers)
- If adoption threatened: Pivot to white-label (OEM deal)

### Risk 4: "Churn Kills Recurring Revenue"
**Mitigation:**
- Target: ≤5% monthly churn
- If >10%: Product issue, reduce price, increase support
- Track NPS quarterly (target ≥50)

---

## X. SUCCESS SCORECARD (End of Year 1)

```
FINANCIAL
├─ Revenue: €90K ARR (target)
├─ MRR: €7.5K (by Dec 2027)
├─ Gross Margin: >70%
└─ Break-even: Achieved

CUSTOMER
├─ Customers: 20 paying
├─ Churn: ≤5% per month
├─ NPS: ≥50
└─ Case studies: 3+ published

PRODUCT
├─ Accuracy: ≥85% (validated)
├─ Uptime: ≥99.5%
├─ Feature completeness: 100%
└─ User satisfaction: ≥4/5 stars

MARKET
├─ Brand: Recognized in legal tech circles
├─ Partnerships: 2+ licensing deals
├─ Authority: Thought leader status (1-2 speaking gigs)
└─ Competitive: Differentiated vs AVOCAT+
```

---

## XI. DECISION TREE: GO / NO-GO

```
Decision 1 (Nov 2026): Pilots exist & engaged?
├─ YES → Proceed to Step 2
└─ NO → Delay until 1 pilot found

Decision 2 (Dec 2026): Accuracy ≥85% proven?
├─ YES → Launch SaaS (Jan 2027)
├─ <85% but improvable → Extend Q4 (fix AI)
└─ <75% → Pivot or shutdown

Decision 3 (Feb 2027): 2+ customers paying?
├─ YES → Accelerate (more pilots, licensing talks)
├─ 1 customer → Continue (need 2 by Mar)
└─ 0 customers → Revisit pricing/product

Decision 4 (Jun 2027): 20 customers + €5K MRR?
├─ YES → Pursue Series pre-A (if desired)
├─ 10 customers + €2.5K MRR → On track (more sales effort)
└─ <10 customers → Pivot or extend timeline
```

---

## XII. NEXT STEPS (IMMEDIATE)

**Week 1 (Nov 29-30):**
- [ ] Contact 5 target avocats → book demos
- [ ] Send pilot proposal to Maître Blanvillain + 4 others
- [ ] Gather willingness-to-pay data

**Week 2 (Dec 1-5):**
- [ ] Run accuracy test (10 dossiers)
- [ ] Compile pilot feedback + testimonials
- [ ] Finalize pricing + tier names

**Week 3 (Dec 6-15):**
- [ ] STAGE 0 verdict (pass/fail)
- [ ] If PASS: Launch SaaS (Stripe integration, landing page)
- [ ] If FAIL: Pivot or extend validation

---

**Document Version:** 1.0  
**Last Updated:** Nov 28, 2026  
**Owner:** Strategic Planning + Revenue Growth
