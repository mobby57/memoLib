# MemoLib : présentation technique et fonctionnelle

**Version :** 1.1 (brouillon, à faire relire avant diffusion)
**Destinataires :** cabinets d'avocats, institutions, entreprises juridiques
**Confidentialité :** document interne / client uniquement

> Ce document distingue ce qui est **en place** dans le code de MemoLib de ce qui est **cible** (architecture de déploiement prévue). Chaque affirmation de sécurité a été comparée au dépôt. Les points non confirmés sont listés en fin de document et ne doivent pas être présentés comme acquis.

---

## 1. Résumé

MemoLib est une application web de gestion des communications et des dossiers pour les professionnels du droit. Elle centralise emails, messages multicanaux et documents, et propose des aides par IA (résumés, classification, recherche de références légales).

| Fonctionnalité | Bénéfice |
|---|---|
| Centralisation multi-canal | Un tableau de bord pour emails, SMS, WhatsApp et documents |
| Aides par IA | Résumés, classification, détection de délais |
| Références légales | Recherche Légifrance / jurisprudence |
| Extraction de documents | OCR sur les documents déposés |
| Conformité RGPD | Consentement, export, suppression sur demande |
| Export | Export PDF des dossiers |

---

## 2. Architecture

### 2.1 Architecture cible : portail sur Railway, application chez l'avocat

> **Statut : cible.** Ce schéma décrit le déploiement visé. Il n'est pas démontré par le dépôt actuel, qui contient aussi des configurations Vercel, Render et Docker. À valider avant diffusion.

```
 CLIENT (navigateur)
        |  HTTPS
        v
 +------------------------------+
 |  RAILWAY (région UE)         |
 |  Portail client              |
 |  - comptes et liens d'accès  |
 |  - dépôts chiffrés en attente|
 +------------------------------+
        ^
        |  HTTPS sortant uniquement
        |  (le poste de l'avocat interroge Railway)
        |
 +------------------------------+
 |  POSTE DE L'AVOCAT (local)   |
 |  MemoLib complet (Docker)    |
 |  - Next.js + PostgreSQL      |
 |  - documents et dossiers     |
 |  - IA, audit trail           |
 +------------------------------+
```

Principes de la cible :

1. Les dossiers et documents sont conservés chez l'avocat.
2. Aucun port n'est ouvert sur le poste de l'avocat : il récupère les dépôts en appels sortants.
3. Le client chiffre ses fichiers avant l'envoi avec la clé publique de l'avocat, de sorte que le portail ne détient pas le contenu en clair. Un module de chiffrement de bout en bout existe dans le code (`src/lib/security/e2e-encryption.ts`). Son intégration au portail reste à confirmer.
4. Après confirmation de réception par le poste local, le portail supprime le dépôt. Une durée maximale de conservation s'applique si le poste est éteint.

### 2.2 Composants en place (prouvés dans le code)

| Composant | Technologie |
|---|---|
| Application | Next.js (App Router), React |
| Base de données | PostgreSQL via Prisma |
| Authentification | Clerk |
| Intégrations | Twilio (SMS), webhooks multicanaux, Légifrance / PISTE, OCR |
| Conteneurs | Dockerfile et docker-compose présents |

---

## 3. Sécurité

### 3.1 En place (prouvé dans le code)

**En-têtes HTTP** (`src/proxy.ts`) :

```
Content-Security-Policy: (politique définie dans le code)
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: (définie dans le code)
```

Les en-têtes `Server` et `X-Powered-By` sont supprimés.

**Authentification :** Clerk.

**Chiffrement applicatif :** AES-256-GCM disponible (`src/lib/security/encryption.ts`). Il est appliqué actuellement au modèle `WorkspaceReasoning` (raisonnement IA des espaces de travail). Il n'est pas appliqué à l'ensemble des tables.

**Piste d'audit :** module d'audit avec utilisateur, action, ressource, adresse IP, user-agent et horodatage, stocké dans la table `auditLog`. Son appel n'est pas encore systématique sur toutes les routes.

**Autres modules présents** (usage à confirmer route par route) : limitation de débit, antivirus, anonymisation de données sensibles, vérification de signature de webhooks, mode confidentiel.

### 3.2 Hébergement et stockage

- Portail : Railway, région à fixer en Europe.
- Données du cabinet : sur le poste de l'avocat. Le chiffrement du disque (par exemple BitLocker), les sauvegardes chiffrées et le verrouillage de session relèvent du cabinet.

---

## 4. Conformité RGPD

Routes présentes : `/api/compliance/consent`, `/api/compliance/export`, `/api/compliance/delete`.

| Principe | Mise en œuvre dans le code |
|---|---|
| Consentement | Enregistrement par type, avec horodatage, IP et version de politique |
| Droit d'accès et portabilité | Export des données de l'utilisateur |
| Droit à l'effacement | Demande, annulation et exécution de suppression |
| Violation de données | Fonction de déclaration |

Durées de conservation configurables par type de donnée : à confirmer avant de l'annoncer.

---

## 5. Intelligence artificielle

Fonctions présentes dans le code : résumés, classification, recherche Légifrance et jurisprudence, extraction par OCR. Une politique de sortie des données (`src/lib/ai/egress-policy.ts`) encadre ce qui est envoyé aux fournisseurs d'IA.

Points à trancher avant diffusion :

- Quel fournisseur et quel modèle sont utilisés en production (le code référence plusieurs fournisseurs).
- Si du contenu de dossier est envoyé à un fournisseur externe : contrat de traitement, anonymisation, ou modèle local.

---

## 6. Points non confirmés (à ne pas annoncer sans preuve)

| Affirmation de l'ancienne version | Constat | Décision |
|---|---|---|
| Azure AD / Entra ID | Le code utilise Clerk | Retirée |
| SAML 2.0 / OpenID Connect | Non trouvé | Retirée |
| MFA obligatoire pour tous | Module 2FA présent, aucune exigence trouvée dans le code | Retirée, à vérifier dans la configuration Clerk |
| Azure Key Vault avec rotation automatique | Client présent, usage marginal, clé de chiffrement en variable d'environnement | Retirée |
| AES-256 sur Azure Storage | Non applicable à l'architecture cible | Retirée |
| Transparent Data Encryption | Réglage d'hébergement, non prouvable par le code | Retirée |
| GraphQL | Aucune occurrence dans le code | Retirée |
| Azure App Service / Static Web Apps | Autre déploiement visé | Remplacée par la section 2.1 |
| Redis pour la performance | Usage non prouvé | Retirée |
| Piste d'audit sur chaque action | Appel non systématique | Nuancée |
| Modèle GPT-4 Turbo, Azure OpenAI | Fournisseur de production non confirmé | Retirée |

---

## 7. Vérifications restantes avant diffusion

1. Confirmer la plateforme de production réelle et supprimer les configurations de déploiement inutilisées.
2. Vérifier dans Clerk si la MFA est imposée.
3. Vérifier que le chiffrement de bout en bout est branché sur le dépôt de documents du portail.
4. Étendre l'appel de la piste d'audit aux routes qui manipulent des données de dossier.
5. Faire relire ce document par une personne qui n'a pas participé à sa rédaction.
