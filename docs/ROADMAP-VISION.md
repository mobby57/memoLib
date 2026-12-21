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

`docs/STATE.md` (généré le 2026-12-21 à `1a2a45275`) donne le verdict **NO-GO données réelles** : 13 contrôles ouverts sur 15, dont 5 P0 (C1, C2, C3, C5, C14). Un pilote avec de vraies données est donc bloqué tant qu'un P0 est ouvert ou non vérifié, indépendamment des 7 critères ci-dessus. Le contrôle C4b (comparaison du secret des crons à temps constant) est détecté ouvert, mais `src/lib/cron/auth.ts:25` utilise `timingSafeEqual` et les 10 crons appellent `cronAuthError` : faux positif probable du détecteur, non corrigé.

## État par critère

| # | Critère | Statut | Preuve et réserves |
|---|---|---|---|
| 1 | Parcours complet avocat-client | **NON VÉRIFIÉ** | Présents (PROUVÉ, fichiers listés) : route `documents/generate-docx`, 3 routes `checklist`, route `dossiers/[id]/invite`. Le parcours de bout en bout n'a pas été exécuté. `STATE.md` : C8 (antivirus et checklist dans deux routes d'upload différentes), C9 (facturation à l'intake), C10 (progression des pièces absente de la liste) ouverts. |
| 2 | Aucun email client sans approbation | **PROUVÉ, avec réserves** | `src/lib/email/outbound-approval.ts` : l'envoi n'a lieu qu'à l'approbation, transition atomique `PENDING` vers `SENT`. 6 fichiers appellent `queueClientEmail`. Le test `outbound-email-approval.test.ts` échoue si un module non listé envoie directement. Réserves : 5 routes envoient directement sur action d'un utilisateur connecté (`emails/send`, `dossiers/[id]/invite`, `dossiers/quick-invite`, `notifications/client-update`, `multichannel/messages`). Seules les deux premières ont été lues ou revues. Les commentaires de la liste `ALLOWED` pour `quick-invite` et `client-update` n'ont pas été relus. |
| 3 | Alertes de délai à l'avocat | **PROUVÉ pour `deadline-alerts`** | `src/lib/cron/deadline-alerts.ts` : `buildDeadlineEmail` lit l'email de l'utilisateur responsable ; le client n'apparaît que dans le texte. Le cron `deadline-email-alerts` n'a pas été lu : NON VÉRIFIÉ. |
| 4 | Documents chiffrés au repos | **PROUVÉ en partie** | `storeEncryptedDocument` (`src/lib/security/document-storage.ts`) chiffre en AES-256-GCM avant d'écrire sur Vercel Blob ou sur disque, et exige `ENCRYPTION_MASTER_KEY`. Réserves : seules les routes d'upload client ont été regardées ; `documents/upload` non vérifiée. C6 ouvert : `decrypt()` retourne la valeur d'origine si le déchiffrement échoue (`src/lib/security/encryption.ts:99`, RAPPORTÉ par `STATE.md`). Chiffrement côté fournisseur de base non vérifié. |
| 5a | `tsc` vert | **NON VÉRIFIÉ** | `npx tsc --noEmit` s'est arrêté avec le code 134 sans afficher d'erreur TypeScript (probable manque de mémoire, non confirmé : la sortie d'erreur n'a pas été conservée). À refaire avec un tas mémoire plus grand, seul, sortie conservée. |
| 5b | 0 vulnérabilité critical ou high | **ÉCHEC (PROUVÉ)** | `npm audit --json` : 3 critical, 13 high, 39 moderate, 55 au total. GitHub annonçait 25 (2 critical, 10 high, 13 moderate) sur la branche par défaut : sources différentes, non réconciliées. |
| 5c | CSP nettoyée | **ÉCHEC (PROUVÉ)** | `src/proxy.ts` (lignes 149 à 154) contient `https://vercel.live`, `https://va.vercel-scripts.com`, `https://*.azurewebsites.net`, `https://*.twilio.com`. `vercel.json:80` contient une seconde CSP avec `'unsafe-eval'` et `'unsafe-inline'`. Quelle CSP est servie en production : NON VÉRIFIÉ. |
| 6 | Unicité `(dossierId, type)` | **ÉCHEC (PROUVÉ)** | Le modèle `LegalDeadline` (champ `type`, pas `typeEcheance`) n'a aucun `@@unique`, seulement des `@@index`. Aucune migration `CREATE UNIQUE INDEX` sur `LegalDeadline`. `src/__tests__/api/legal-deadlines.test.ts` existe mais est **exclu** de `vitest.config.ts`. Aucun test de concurrence trouvé. |
| 7 | `multichannel/messages` corrigé | **PROUVÉ** | Commits `895380a13` et `1a2a45275`. Relecture indépendante (`semantic_reviewer`) : PASS sans défaut majeur. Mutation test : 13 tests sur 14 échouent sur l'ancien POST. 29 tests passent. CI GitHub non consultée. Réserves : pas de contrôle de rôle ni de rate limit sur le POST ; `FEATURE_MULTICHANNEL` en production non vérifié. |

## Écarts classés, en attente de feu vert

| Rang | Écart | Critère | Périmètre pressenti (à confirmer avant toute autorisation) |
|---|---|---|---|
| 1 | Contrainte d'unicité sur les échéances | 6 | `prisma/schema.prisma`, nouvelle migration, test. Exige une décision sur les doublons existants avant la contrainte. |
| 2 | CSP : retirer Vercel, azurewebsites, twilio et réconcilier `vercel.json` avec `proxy.ts` | 5c | `src/proxy.ts`, `vercel.json`. Exige de savoir quelle CSP est servie. |
| 3 | Vulnérabilités critical et high | 5b | `package.json`, lockfile. À trier avant toute montée de version. |
| 4 | Typage complet | 5a | Aucun fichier d'abord : relancer `tsc` avec la sortie conservée. |
| 5 | Parcours de bout en bout | 1 | Aucun fichier d'abord : scénario à exécuter. |
| 6 | Relire les envois directs restants et `deadline-email-alerts` | 2, 3 | Lecture seule. |
| 7 | P0 de `STATE.md` | transverse | Voir `docs/STATE.md`. Un chantier par contrôle. |

## Limites de cet audit

- Les routes d'`api/` n'ont pas toutes été lues (312 fichiers `route.ts`, selon `docs/security-audits/MEMOLIB-GAP-ANALYSIS.md`).
- Rien n'a été vérifié sur la production, Railway, Vercel, Cloudflare, GitHub Actions ou PostgreSQL.
- Aucun parcours utilisateur n'a été exécuté.
