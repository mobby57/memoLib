# Inventaire : facturation par dossier suivi, crédits de désistement, complétion client

Tâche 1 du plan (lecture seule). Branche `fix/billing-ai-egress-ci`, HEAD de départ `a0db51667`.

Statuts : **PROUVÉ** = lu dans un fichier ou une commande de cette session. **NON VÉRIFIÉ** = hypothèse.

## 1. Facturation actuelle (PROUVÉ)

- `src/lib/billing/usage-billing-safe.ts` : `billDossierUsage(dossierId, tenantId)` envoie un événement
  Stripe `dossier_valide` (29 € HT par dossier, montant porté par le Price Stripe lié au meter).
- Déclenchement : `POST /api/client/intake` (`src/app/api/client/intake/route.ts`), après l'écriture de
  `Dossier.clientCompletedAt`. Appel « fire and forget ».
- Idempotence : `UPDATE ... WHERE billedAt IS NULL AND clientCompletedAt IS NOT NULL` (atomique), puis
  `identifier` Stripe déterministe `dossier-<id>`. Si Stripe échoue (hors doublon), `billedAt` est remis à `null`.
- Un client qui se désiste avant de soumettre son formulaire n'est pas facturé.
- Un événement Stripe envoyé ne s'annule pas simplement : un crédit doit donc être interne.

### Trous constatés (PROUVÉ)
- `billDossierUsage` renvoie `not-configured` ou `no-customer` sans trace : `billedAt` reste `null`.
- Aucun rapprochement : après un échec Stripe, rien ne relance les dossiers complétés mais non facturés.

## 2. Flux d'invitation et wizard (PROUVÉ)

- `POST /api/dossiers/quick-invite` : crée client, dossier (`statut = en_attente_client`) et invitation en un lot,
  jeton hashé, expiration 7 jours.
- `POST /api/dossiers/[id]/invite` : invitation sur un dossier existant (1 à 30 jours).
- `POST /api/invitations/accept` : vérifie l'email Clerk, consomme le jeton, crée un `AccessGrant`.
- Page `src/app/[locale]/invitation/[token]/page.tsx` puis redirection vers `espace-client/[dossierId]`.
- `ClientIntakeForm.tsx` : choix de langue FR/AR et traduction. `ClientPortalUI.tsx` : dépôt de pièces
  (`/api/client/documents/upload`).
- Manque : choix « pièces maintenant ou plus tard », choix du canal, lien entre l'intake et
  `DossierChecklistItem`, vue des pièces manquantes pour l'avocat.

## 3. RLS (PROUVÉ, réserve)

- 39 modèles ont un `tenantId`. Les migrations RLS couvrent 15 de ces modèles (`Client`, `Dossier`, `Email`,
  `Document`, `LegalDeadline`, `Facture`, `AuditLog`, `Ecriture`, `CompteComptable`, `Journal`,
  `MouvementBancaire`, `DeclarationTVA`, `MouvementCARPA`, `Invitation`, `AccessGrant`), plus `LigneEcriture`
  et `UserConsent` (via une table liée).
- 24 modèles à `tenantId` n'ont aucune politique : `AIUsageLog`, `ArchivePolicy`, `CalendarEvent`,
  `CommunityTemplate`, `TimeEntry`, `DossierChecklistItem`, `Draft`, `EmailAccount`, `InformationUnit`, `Proof`,
  `QuotaEvent`, `Report`, `Subscription`, `TenantSettings`, `UsageRecord`, `User`, `TenantMembership`,
  `WorkflowExecution`, `Case`, `EmailLog`, `Workspace`, `Procedure`, `WorkspaceReasoning`,
  `OutboundEmailApproval`.
- Écart avec la note `PRODUCTION-GATE.md` (16 tables) : NON VÉRIFIÉ. Aucune base réelle n'a été interrogée ;
  des politiques posées à la main n'apparaîtraient pas dans les migrations. Aucun `@@map` dans le schéma.
- Chaque nouvelle table de ce chantier doit avoir la RLS dès sa création.
- Précision (voir section 7) : plusieurs de ces 24 modèles (`AIUsageLog`, `QuotaEvent`, `UsageRecord`, `Case`,
  `EmailLog`, `Workspace`, `Procedure`, `WorkspaceReasoning`) n'ont aucune table dans l'historique de migrations.
  La RLS ne peut pas s'y poser tant que ces tables n'existent pas par migration.

## 4. Clients Prisma (PROUVÉ)

- `src/lib/prisma.ts` : `getSystemPrisma()` ouvre un second client si `SYSTEM_DATABASE_URL` est défini (sinon
  retombe sur le client habituel). Déjà utilisé par les crons et webhooks.
- Helpers de contexte de cabinet : `getSecurePrisma`, `withTenantContext`, `withTenantContextTransaction`,
  `withTenantContextBatch`.
- `docs/ops/PRODUCTION-GATE.md` est en partie périmé sur ce point.
- Routes qui utilisent encore le client simple (liste partielle, la recherche s'arrête à 100 résultats) :
  `api/audit-logs`, `api/calendar`, `api/clients`, `api/dossiers`, `api/exports/fec`.

## 5. Décisions de l'utilisateur

1. **Crédit interne** : `BillingCredit` et `BillingLedger` remplacent la `BillingUnit` du plan. Le crédit est
   consommé dans `billDossierUsage` : si un crédit est disponible, aucun événement Stripe n'est envoyé.
2. **Délai du crédit** : 14 jours après `billedAt`, et seulement si aucun traitement IA n'a été lancé sur le
   dossier.
3. **Rapprochement** : une tâche est ajoutée au plan, un cron qui refacture les dossiers avec
   `clientCompletedAt` renseigné et `billedAt` nul.
4. Reste inchangé : plafond de crédits actifs par avocat, réouverture du dossier d'origine pour un même email,
   journal d'audit en ajout seul, annulation à la place de suppression, anonymisation des données du client.

## 6. Plan ajusté

- Tâche 2 : migration `BillingCredit` + `BillingLedger` (RLS, journal en insertion seule).
- Tâche 3 : remplacée par la consommation du crédit dans `billDossierUsage` et l'écriture du journal.
- Tâche 4 : désistement (annulation, éligibilité, anonymisation, crédit).
- Tâche 5 : plafond et verrou de concurrence.
- Tâche 6 : modèles par avocat, avec RLS sur `DossierChecklistItem`.
- Tâche 7 : extension du wizard existant (pas de création de zéro).
- Tâche 8 : facturation à deux niveaux et cron de rapprochement.
- Tâches 9 et 10 : inchangées.

## 7. Ajout (tâche 3) : l'historique de migrations ne reproduit pas le schéma Prisma

PROUVÉ le 2026-12-10 : base PostgreSQL 16 jetable (Docker, port 55432) migrée par `prisma migrate deploy`, puis
`prisma migrate diff --from-url <base> --to-schema-datamodel prisma/schema.prisma --script`.

Éléments du schéma Prisma absents de l'historique de migrations :

- 28 tables : `AIUsageLog`, `QuotaEvent`, `StripeWebhookEvent`, `UsageRecord`, `VerificationToken`, `Case`,
  `EmailLog`, `DatabaseDiagnosticLog`, `Workspace`, `Procedure`, `ProcedureChecklistItem`,
  `WorkspaceChecklistItem`, `ProcedureDeadline`, `WorkspaceDocument`, `WorkspaceMessage`, `TimelineEvent`,
  `WorkspaceNote`, `WorkspaceAlert`, `Task`, `WorkspaceReasoning`, `Fact`, `ContextHypothesis`, `Obligation`,
  `MissingElement`, `Risk`, `ProposedAction`, `ReasoningTrace`, `ReasoningTransition`.
- Colonnes : `Client.profession`, `Client.situationFamiliale`, `CommunityTemplate.responsableId`,
  `Document.antivirusDetails/antivirusEngine/antivirusScannedAt/antivirusStatus/caseId/sha256`,
  `Draft.procedureId`, `Email.needsResponse/workspaceId`, `User.emailVerified/resetToken/resetTokenExpiry`.
- Sens inverse : le diff proposerait de supprimer `_ClientDossierTenantLookup` et `_InvitationTenantLookup`
  (déjà signalé dans `PRODUCTION-GATE.md`, section 4) et des défauts `updatedAt` sur `AccessGrant`,
  `Invitation`, `TenantMembership`.

Conséquences constatées :

- Une base créée uniquement par `migrate deploy` n'a pas `Client.situationFamiliale` : une création de client par
  Prisma échoue (`The column Client.situationFamiliale does not exist`), de même `User.emailVerified`.
- `POST /api/client/intake` écrit `Document.antivirusStatus`, absente des migrations.
- Le test existant `tests/integration/intake-billing.e2e.test.ts` échoue sur une telle base (`User.emailVerified`).
  Il n'a donc pas pu être relancé pour la tâche 3. Les cas de facturation y sont repris dans
  `src/__tests__/billing/usage-billing-credit.db.test.ts`, sauf l'accès refusé à un utilisateur sans droit.
- `e2e/global-setup.ts`, le CI et les scripts de déploiement utilisent `prisma migrate deploy`.
- NON VÉRIFIÉ : comment la base de production actuelle a été créée (probablement `db push`, d'où le baseline P3005
  de `PRODUCTION-GATE.md`, section 4). Aucune base réelle n'a été interrogée.

Décision de l'utilisateur : traiter cet écart dans le chantier production et RLS, avec un inventaire complet,
avant toute migration en production. Aucune migration de rattrapage n'a été écrite ni appliquée.

## 8. Tâche 4 : annulation, crédit et règle « contenu livré »

Module : `src/lib/billing/dossier-cancellation.ts` (`cancelDossier`). Annule (statut `ANNULE`, jamais de suppression),
journalise (`DOSSIER_CANCELLED`, puis `CREDIT_ISSUED` ou `CREDIT_DENIED`), supprime les documents sans preuve rattachée
(clés de stockage renvoyées pour purge après commit) et anonymise le dossier, puis le client seulement s'il n'a ni autre
dossier, ni facture, ni document restant.

Faille relevée par l'utilisateur : « il reçoit les documents, les imprime, puis annule : je perds ». Une première version
ne refusait le crédit que si une pièce avait été traitée (OCR/IA). Elle est corrigée :

- Crédit refusé dès que le contenu est livré : formulaire soumis (`clientCompletedAt`) ou au moins un document.
  Raison : lecture, téléchargement, export et impression ne sont pas traçables de façon fiable (PROUVÉ : au moins 5
  chemins livrent du contenu, `documents/download`, `documents/download/[id]`, `dossiers/export`,
  `dossiers/[id]/dossier-pdf`, téléchargement des espaces de travail ; seul l'export PDF écrit une trace d'audit).
- Conditions du crédit : dossier facturé, contenu non livré, 14 jours au plus après `billedAt`.

Conséquence à décider : `billDossierUsage` ne facture qu'après `clientCompletedAt`. Un dossier facturé est donc
toujours « livré » et ne donne jamais de crédit : avec le modèle de facturation actuel, le crédit n'est pas atteignable
en production. Il le devient seulement si une unité est réservée ou facturée à la génération du dossier (création ou
invitation), avant toute livraison. Choix à faire par l'utilisateur :

- A. Facturer ou réserver une unité à la génération du dossier ; le crédit couvre un désistement avant formulaire.
- B. Garder la facturation à la complétion et supprimer la notion de crédit (un dossier complété est dû).

Autres limites : plafond de crédits (tâche 5) ; `PATCH /api/dossiers/[id]` accepte tout `statut` et peut remettre en
`en_cours` un dossier annulé (le journal empêche seulement un second crédit) ; un client qui revient après anonymisation
n'est pas reconnu ; le compte `User` lié au client n'est pas anonymisé ; `Client.profession` et `situationFamiliale`
sont effacées seulement si ces colonnes existent (voir section 7).

## 9. Limites

- Aucun test n'a été lancé pour l'inventaire (tâche 1). Les tests des tâches 2 et 3 sont décrits dans les commits
  `15fb90762` et `86654fe44`.
- La compatibilité de l'anonymisation avec les obligations légales de conservation d'un avocat n'est pas
  validée (à confirmer avec un juriste).
- `ENCRYPTION_MASTER_KEY` inchangée : risque à traiter séparément.
