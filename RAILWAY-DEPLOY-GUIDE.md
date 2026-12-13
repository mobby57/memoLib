# 🚂 Guide de Déploiement MemoLib sur Railway

**Date:** 13 Décembre 2026  
**Status:** ✅ Prêt à déployer  
**Modèle Tarifaire:** Hybrid (€99 + €20/dossier)

---

## 📋 Checklist PRE-DEPLOY

```
✅ .env.production rempli à 95%
✅ .railway/railway.ts mis à jour avec Stripe + Mistral
✅ Dockerfile validé
✅ Database Neon configurée
✅ Stripe metered billing actif
```

---

## 🚀 Étapes de Déploiement

### **Étape 1: Pré-requis**

```bash
# 1. Installer Railway CLI
npm install -g @railway/cli

# 2. Se connecter à Railway
railway login

# 3. Vérifier la config Railway (dans votre repo)
cat .railway/railway.ts
```

---

### **Étape 2: Mettre à Jour les Variables Railway**

Avant de déployer, vous DEVEZ ajouter les variables dans Railway Dashboard:

**Allez sur:** https://railway.app → Votre projet MemoLib

#### **Variables à ajouter/mettre à jour:**

```
# Stripe Pricing (NEW)
STRIPE_PUBLISHABLE_KEY=pk_live_51RHkTUGGpFHOYhHEFTBHGr0BRcDGcBBM5dhFWxzpCb9gQkk6ShFcHrEJQ8HLojixi4SxiNHYSS8o8xjWsHolhKvl00oicLNycB
STRIPE_PRICE_STARTER_MONTHLY=price_1Um5UGGGpFHOYhHEpy95fkvG
STRIPE_PRICE_PROFESSIONAL_MONTHLY=price_1Um5UxGGpFHOYhHEQsU1GZ3e
STRIPE_PRICE_METERED_DOSSIER=price_1Um5VvGGpFHOYhHEuSf2VLe3

# IA (NEW)
MISTRAL_API_KEY=mstrl_REtsJoUx4Q7PCqD9K4UNWXHmW7e233Jr_1jzOix

# (Les autres variables sont déjà là: DATABASE_URL, GOOGLE_CLIENT_*, etc.)
```

**Comment ajouter dans Railway:**

1. Allez sur votre service **memolib** dans Railway
2. Onglet **Variables**
3. Copiez-collez les variables ci-dessus
4. Cliquez **Save**

---

### **Étape 3: Vérifier la Config Railway (TypeScript IaC)**

```bash
# Depuis la racine du projet
cd /path/to/memolib-production

# Vérifier la config (dry-run, aucun changement)
railway config plan

# Si tout est bon, appliquer:
railway config apply --yes
```

**Sortie attendue:**
```
✓ Postgres volume: 5000 MB
✓ Websocket server: 1 replica (europe-west4)
✓ MemoLib service: 1 replica (europe-west4)
✓ Domain: memolib.space
```

---

### **Étape 4: Déclencher le Déploiement**

**Option 1: Via Railway CLI**
```bash
railway deploy
```

**Option 2: Via GitHub (Recommandé)**
1. Commitez les changements `.railway/railway.ts`
2. Poussez vers `main` ou `production`
3. Railway détecte automatiquement et déploie

```bash
git add .railway/railway.ts
git commit -m "feat: Update Railway config with Stripe pricing and Mistral API"
git push origin main
```

---

### **Étape 5: Vérifier le Déploiement**

```bash
# Logs en temps réel
railway logs

# Status du health check
# Cherchez: ✓ [200] /api/health
```

**URL de production:**
```
https://memolib.space
```

---

## 🔍 Validation POST-DEPLOY

### **1. Vérifier les Variables**

```bash
railway variables
```

Cherchez:
```
✓ STRIPE_PUBLISHABLE_KEY=pk_live_...
✓ STRIPE_PRICE_STARTER_MONTHLY=price_1Um5UG...
✓ STRIPE_PRICE_METERED_DOSSIER=price_1Um5Vv...
✓ MISTRAL_API_KEY=mstrl_REtsJoUx...
```

---

### **2. Tester l'API**

```bash
# Health check
curl https://memolib.space/api/health

# Réponse attendue:
# {"status":"ok","timestamp":"2026-12-13T06:58:00Z"}
```

---

### **3. Tester la Création de Subscription (Stripe)**

```bash
# Si vous avez un client test:
curl -X POST https://memolib.space/api/billing/create-subscription \
  -H "Authorization: Bearer <USER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "priceId": "price_1Um5UGGGpFHOYhHEpy95fkvG",
    "billingCycle": "monthly"
  }'

# Réponse attendue:
# {"subscriptionId":"sub_...","status":"active","nextBillingDate":"2027-01-13"}
```

---

### **4. Tester le Metered Usage**

```bash
# Créer un dossier (devrait déclencher la facturation)
curl -X POST https://memolib.space/api/dossiers \
  -H "Authorization: Bearer <USER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"client":"Jean Dupont","caseType":"CESEDA"}'

# Vérifier dans Stripe Dashboard:
# → Products → MemoLib - Dossier Usage
# → Vous devriez voir la métrique incrémentée
```

---

## 🚨 Troubleshooting

### **Problème: "STRIPE_PUBLISHABLE_KEY not found"**

```bash
# Solution: Vérifier que la variable est bien dans Railway
railway variables | grep STRIPE_PUBLISHABLE_KEY

# Si absent, l'ajouter:
railway variable STRIPE_PUBLISHABLE_KEY pk_live_51RHkTU...
```

---

### **Problème: "MISTRAL_API_KEY not found"**

```bash
# Solution: Vérifier et ajouter
railway variable MISTRAL_API_KEY mstrl_REtsJoUx...

# Tester la clé Mistral:
curl -X POST https://api.mistral.ai/v1/chat/completions \
  -H "Authorization: Bearer mstrl_REtsJoUx..." \
  -H "Content-Type: application/json" \
  -d '{"model":"mistral-small","messages":[{"role":"user","content":"test"}]}'
```

---

### **Problème: "Database connexion error"**

```bash
# Vérifier DATABASE_URL en Railway:
railway variables | grep DATABASE_URL

# Si elle est vide, elle est probablement dans .env.production
# (Railway ne charge pas .env.production, seulement les variables Railway)

# Solution: Ajouter DATABASE_URL à Railway:
railway variable DATABASE_URL postgresql://neondb_owner:...
```

---

### **Problème: "Healthcheck timeout"**

```bash
# Logs détaillés:
railway logs --tail 100

# Cherchez les erreurs au startup
# Causes courantes:
# 1. DATABASE_URL manquant ou incorrect
# 2. ENCRYPTION_MASTER_KEY incorrect
# 3. Prisma migrations non exécutées
```

**Solution: Exécuter les migrations**

```bash
# Via Railway terminal:
railway shell

# Dans le shell:
$ npx prisma migrate deploy
$ npm run build
$ npm run start
```

---

## 📊 Monitoring POST-DEPLOY

### **1. Logs Temps Réel**

```bash
railway logs --follow
```

Cherchez:
```
✓ Listening on 0.0.0.0:3000
✓ Database connected
✓ Stripe metering initialized
✓ Health check: OK
```

---

### **2. Métriques Railway**

Allez sur: https://railway.app → Votre projet → Graphs

Vérifiez:
- CPU: < 50%
- Memory: < 256MB
- Network I/O: OK
- Restarts: 0

---

### **3. Sentry (Error Tracking)**

Allez sur: https://sentry.io → MemoLib project

Cherchez:
- 0 erreurs critiques (P1-P2)
- Pas de timeouts
- Pas de 503 Service Unavailable

---

### **4. Stripe Metering**

Allez sur: https://dashboard.stripe.com → Products → MemoLib - Dossier Usage

Cherchez:
- Usage metrics au cours des 24 dernières heures
- Invoices générées correctement

---

## 🎯 Checklist FINAL

```
✅ .railway/railway.ts mis à jour
✅ Variables Stripe + Mistral ajoutées à Railway
✅ Déploiement lancé (via CLI ou GitHub)
✅ Health check: 200 OK
✅ Logs: Pas d'erreurs
✅ Stripe metering: Actif
✅ Database: Connected
✅ Sentry: 0 P1 errors
✅ URL accessible: https://memolib.space
```

---

## 🚀 Prochaines Étapes

1. **Envoyer pilots emails** (Nov 29-30) avec nouveau pricing
2. **Tester 1-2 subscriptions** avec vrais avocats
3. **Collecter feedback** sur pricing + UI
4. **Itérer basé sur données** (€20 vs €25/dossier test)

---

## 📞 Support

Si vous avez des problèmes:

1. **Railway Support:** https://railway.app/support
2. **Stripe Support:** https://stripe.com/docs/support
3. **Mistral Support:** https://docs.mistral.ai

---

**Document Version:** 1.0  
**Status:** ✅ PRÊT À DÉPLOYER  
**Next Review:** 15 Décembre 2026 (après premiers pilots)
