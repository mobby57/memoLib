# MemoLib : vision et critères du jalon PILOTE

Statuts : **PROUVÉ** = vérifié par une commande exécutée dans la session d'audit, résultat cité. **RAPPORTÉ** = fourni par un autre document ou outil, non revérifié. **NON VÉRIFIÉ** = hypothèse ou information manquante.

Audit réalisé en lecture seule le 2026-12-21, à `HEAD 1a2a45275` (branche `fix/billing-ai-egress-ci`). Cet audit n'a modifié aucun fichier hors ce document. Il ne remplace pas une validation par un agent distinct ou un humain.

## Jalon visé

**PILOTE.** Pas la première vente, pas Local-First.

## Vision (jalon Pilote)

Les avocats pilotes peuvent utiliser MemoLib en confiance. Le portail client et l'application sont sur Railway. L'IA assiste et ne décide pas.

## Critères du jalon Pilote

1. Un avocat peut se connecter, créer un dossier, inviter un client, recevoir ses documents, valider la checklist et générer un acte Word.
2. Aucun envoi d'email externe vers un client sans approbation explicite de l'avocat.
3. Les alertes de délai sont envoyées à l'avocat, pas au client.
4. Les documents sont chiffrés au repos.
5. `tsc` vert, 0 vulnérabilité critical ou high, CSP nettoyée (ni Vercel, ni azurewebsites, ni twilio).
6. Unicité `(dossierId, type d'échéance)` garantie (contrainte en base ou test de concurrence).
7. `multichannel/messages` corrigé.

## Hors du jalon Pilote

- Local-First (PC de l'avocat, synchronisation, Ollama).
- Quota de stockage branché sur les uploads.
- Purge du sas.
- Coût IA par dossier mesuré.
- Mistral : retry et file d'attente.
- README mis à jour (bloqué tant que les critères 1 à 7 ne sont pas stables).

## Contrainte transverse

`docs/STATE.md` (généré le 2026-12-21 à `1a2a45275`) donne le verdict **NO-GO données réelles** : 13 contrôles ouverts sur 15, dont 5 P0 (C1, C2, C3, C5, C14). Un pilote avec de vraies données est donc bloqué tant qu'un P0 est ouvert ou non vérifié, indépendamment des 7 critères ci-dessus. Le contrôle C4b (comparaison du secret des crons à temps constant) est détecté ouvert, mais `src/lib/cron/auth.ts:25` utilise `timingSafeEqual` et les 10 crons appellent `cronAuthError` : faux positif du détecteur, confirmé (PROUVÉ) : `src/lib/cron/auth.ts` compare des empreintes SHA-256 avec `timingSafeEqual`, et les 10 crons passent par `cronAuthError`. `STATE.md` n'est pas mis à jour.

## État par critère

| # | Critère | Statut | Preuve et réserves |
|---|---|---|---|
| 1 | Parcours complet avocat-client | **NON VÉRIFIÉ** | Présents (PROUVÉ, fichiers listés) : route `documents/generate-docx`, 3 routes `checklist`, route `dossiers/[id]/invite`. Le parcours de bout en bout n'a pas été exécuté. `STATE.md` : C8 (antivirus et checklist dans deux routes d'upload différentes), C9 (facturation à l'intake), C10 (progression des pièces absente de la liste) ouverts. |
| 2 | Aucun email client sans approbation | **PROUVÉ, avec réserves** | `src/lib/email/outbound-approval.ts` : l'envoi n'a lieu qu'à l'approbation, transition atomique `PENDING` vers `SENT`. 6 fichiers appellent `queueClientEmail`. Le test `outbound-email-approval.test.ts` échoue si un module non listé envoie directement. Réserves : 5 routes envoient directement sur action d'un utilisateur connecté (`emails/send`, `dossiers/[id]/invite`, `dossiers/quick-invite`, `notifications/client-update`, `multichannel/messages`). Seules les deux premières ont été lues ou revues. Les commentaires de la liste `ALLOWED` pour `quick-invite` et `client-update` n'ont pas été relus. |
| 3 | Alertes de délai à l'avocat | **PROUVÉ pour `deadline-alerts`** | `src/lib/cron/deadline-alerts.ts` : `buildDeadlineEmail` lit l'email de l'utilisateur responsable ; le client n'apparaît que dans le texte. Le cron `deadline-email-alerts` n'a pas été lu : NON VÉRIFIÉ. |
| 4 | Documents chiffrés au repos | **PROUVÉ en partie** | `storeEncryptedDocument` (`src/lib/security/document-storage.ts`) chiffre en AES-256-GCM avant d'écrire sur Vercel Blob ou sur disque, et exige `ENCRYPTION_MASTER_KEY`. Réserves : seules les routes d'upload client ont été regardées ; `documents/upload` non vérifiée. C6 ouvert : `decrypt()` retourne la valeur d'origine si le déchiffrement échoue (`src/lib/security/encryption.ts:99`, RAPPORTÉ par `STATE.md`). Chiffrement côté fournisseur de base non vérifié. |
| 5a | `tsc` vert | **PROUVÉ vert, avec réserve majeure** | `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` à `c66a20fe1` : code de sortie 0, 0 erreur. Les 7 erreurs TS2693 de `dossier-cancellation.ts` étaient dues au module ambiant `src/types/prisma.d.ts`. **Réserve :** ce même fichier déclare `PrismaClient` avec `[key: string]: any` et `Prisma` comme type seulement, et remplace les types générés de `@prisma/client` pour tout le projet. Le vert de `tsc` ne vérifie donc presque rien sur les requêtes Prisma (effet complet NON VÉRIFIÉ : retrait du stub non mesuré). `types/index.d.ts` et `types/prisma-stub.d.ts` font la même chose mais sont hors de l'`include` du `tsconfig`. |
| 5b | 0 vulnérabilité critical ou high | **ÉCHEC (PROUVÉ)** | `npm audit --json` : 3 critical, 13 high, 39 moderate, 55 au total. GitHub annonçait 25 (2 critical, 10 high, 13 moderate) sur la branche par défaut : sources différentes, non réconciliées. |
| 5c | CSP nettoyée | **ÉCHEC (PROUVÉ)** | `src/proxy.ts` (lignes 149 à 154) contient `https://vercel.live`, `https://va.vercel-scripts.com`, `https://*.azurewebsites.net`, `https://*.twilio.com`. `vercel.json:80` contient une seconde CSP avec `'unsafe-eval'` et `'unsafe-inline'`. **CSP servie en production : celle de `proxy.ts` (PROUVÉ)** : `curl -sI https://memolib.space/fr` renvoie `nonce-` et `strict-dynamic`, sans `unsafe-eval`, avec `Server: railway-hikari`, et contient encore `vercel.live`, `va.vercel-scripts.com`, `*.azurewebsites.net`, `*.twilio.com`. `vercel.json` n'est pas la CSP servie. |
| 6 | Unicité `(dossierId, type)` | **ÉCHEC (PROUVÉ)** | Le modèle `LegalDeadline` (champ `type`, pas `typeEcheance`) n'a aucun `@@unique`, seulement des `@@index`. Aucune migration `CREATE UNIQUE INDEX` sur `LegalDeadline`. `src/__tests__/api/legal-deadlines.test.ts` existe mais est **exclu** de `vitest.config.ts`. Aucun test de concurrence trouvé. |
| 7 | `multichannel/messages` corrigé | **PROUVÉ** | Commits `895380a13`, `1a2a45275` et `bba46d67f` (typage). Relecture indépendante (`semantic_reviewer`) : PASS sans défaut majeur. Mutation test : 13 tests sur 14 échouent sur l'ancien POST. 29 tests passent. CI GitHub non consultée. Réserves : pas de contrôle de rôle ni de rate limit sur le POST ; `FEATURE_MULTICHANNEL` en production non vérifié. |

## Écarts classés, en attente de feu vert

| Rang | Écart | Critère | Périmètre pressenti (à confirmer avant toute autorisation) |
|---|---|---|---|
| 1 | Contrainte d'unicité sur les échéances | 6 | `prisma/schema.prisma`, nouvelle migration, test. Exige une décision sur les doublons existants avant la contrainte. |
| 2 | CSP : retirer Vercel, azurewebsites, twilio et réconcilier `vercel.json` avec `proxy.ts` | 5c | `src/proxy.ts`, `vercel.json`. Exige de savoir quelle CSP est servie. |
| 3 | Vulnérabilités critical et high | 5b | `package.json`, lockfile. À trier avant toute montée de version. |
| 4 | Retirer le stub `src/types/prisma.d.ts` et mesurer les erreurs réelles de `tsc` | 5a | `src/types/prisma.d.ts`. Mesure d'abord hors dépôt, sans commit. Possible vague d'erreurs. |
| 5 | E2E-1 à E2E-6 (voir la section « Parcours ») | 1 | Voir les contraintes d'environnement ci-dessous. |
| 6 | Relire les envois directs restants et `deadline-email-alerts` | 2, 3 | Lecture seule. |
| 7 | P0 de `STATE.md` | transverse | Voir `docs/STATE.md`. Un chantier par contrôle. |

## Parcours

Aucun parcours n'a été exécuté de bout en bout : le statut de chacun est **NON VÉRIFIÉ** pour le parcours complet, même quand les routes sont PROUVÉES présentes.

| # | Parcours | Étapes comprises | Pilote |
|---|---|---|---|
| 1 | Avocat : dossier et invitation | Connexion (Clerk), création du dossier, invitation par `dossiers/[id]/invite` ou `quick-invite`, email Resend avec lien à jeton. | **P0** |
| 2 | Client : dépôt de pièces | Lien, `client/intake`, `client/documents/upload` (10 Mo, PDF/JPEG/PNG, contrôle des octets d'en-tête, rate limit, chiffrement avant stockage). Deux routes d'upload distinctes (C8). | **P0** |
| 3 | Avocat : checklist et acte | Routes `checklist`, `documents/generate-docx`. Progression absente de la liste des dossiers (C10). | **P0** |
| 4 | Délais légaux | `deadline-alerts` : J-7, J-3, J-1, puis `OVERDUE`. Destinataire : l'**avocat responsable**, sans file d'approbation. | **P0** |
| 5 | Relances au client avec approbation | `relance-pieces`, `rappel-audiences`, `invoice-reminders` vers `queueClientEmail`, état `PENDING`, approbation par l'avocat, envoi. | **P0** |
| 6 | Email entrant vers dossier | Webhook, déduplication, analyse IA, création du dossier. | Hors pilote (Q1 2027) |
| 7 | Écrire à un client | `emails/send`, `multichannel/messages`. | P1 (déjà prouvé, à ne pas casser) |
| 8 | Abonnement et facturation | Création du cabinet, essai, Stripe, facturation à l'usage, plafond IA. Facturation déclenchée à la soumission du formulaire (C9). | **P0** |
| 9 | IA assistée | Version minimale : résumé et classification. Jurisprudence hors pilote. | P1 |

Règle : un parcours P0 a un E2E vert avant le démarrage du pilote. Un parcours P1 marche et peut être vérifié à la main au premier jour. Un parcours hors pilote n'entre pas dans ce document.

C8, C9 et C10 (`docs/STATE.md`) sont des écarts de parcours à traiter avant les E2E correspondants. L'alerte de délai (parcours 4) va à l'avocat. La relance au client (parcours 5) passe par la file d'approbation (table `OutboundEmailApproval`). Les deux E2E sont distincts.

## E2E à construire

| E2E | Parcours | Ce qu'il doit prouver | Chemin de test (à confirmer) |
|---|---|---|---|
| E2E-1 | 1 | Connexion, création du dossier, invitation, email reçu, jeton valide. | `tests/e2e/` |
| E2E-2 | 2 puis 3 | Le client ouvre le lien, dépose un PDF, la checklist est mise à jour. | `tests/e2e/` |
| E2E-3 | 3 | L'avocat génère un acte, un docx valide est téléchargé. | `tests/e2e/` |
| E2E-4 | 4 | Un dossier avec échéance produit l'alerte J-7 à l'avocat. | `tests/e2e/` |
| E2E-5 | 5 | Le cron de relance crée une approbation `PENDING`, l'avocat approuve, l'email part. | `tests/e2e/` |
| E2E-6 | 8 | Dossier, événement Stripe, facture cohérente. Doit révéler si C9 est vrai. | `tests/e2e/` |

Environnement (PROUVÉ par lecture) : Playwright 1.58 est installé, `tests/e2e/` contient 15 fichiers de test, et `playwright.config.ts` est suivi. `playwright.invitation.config.ts` (non suivi) refuse de démarrer sans `MEMOLIB_E2E_DISPOSABLE=YES` et sans `MEMOLIB_E2E_DATABASE_URL` pointant vers une base PostgreSQL **jetable**, et exige les clés Clerk et une clé de chiffrement de test. Aucun E2E ne doit viser la base de production. Le résultat des E2E existants n'a pas été exécuté : NON VÉRIFIÉ.

## Limites de cet audit

- Les routes d'`api/` n'ont pas toutes été lues (312 fichiers `route.ts`, selon `docs/security-audits/MEMOLIB-GAP-ANALYSIS.md`).
- Rien n'a été vérifié sur la production, Railway, Vercel, Cloudflare, GitHub Actions ou PostgreSQL.
- Aucun parcours utilisateur n'a été exécuté.
