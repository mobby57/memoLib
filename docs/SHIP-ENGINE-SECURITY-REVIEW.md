# SHIP ENGINE — Revue de securite

Date: 26 novembre 2026
Mode: READ_ONLY
Mission: MDEV-SHIP-ENGINE-001

## Verdict prealable

**NO-GO implementation** tant que les protections D5.8/D5.9 effectives ne sont pas inspectees dans leur depot d'implementation canonique.

Le baseline confirme les principes, mais plusieurs garanties critiques restent partielles ou non verifiables.

## Menaces et controles attendus

| Menace | Controle obligatoire | Etat audit |
|---|---|---|
| Autoapprobation | Identites agent/developpeur/humain independantes | Non confirme |
| Diff modifie apres approbation | Recalcul du diff canonique + rejet | Documente, implementation inconnue |
| Depot substitue | Repository ID cryptographiquement lie | A implementer/verifier |
| Branche substituee | Branch SHA/reference liee | A implementer/verifier |
| Base commit modifie | Base commit SHA obligatoire | A implementer/verifier |
| Autorisation expiree | TTL + horodatage/freshness | Documente |
| Patch malveillant | Analyse, sandbox, tests independants | CI existante, independent Reviewer absent |
| Fichier cache | Liste explicite des fichiers autorises | Non confirme |
| Cross-tenant | Cibles isolees, RLS/Tenant context | Requis pour toute operation de donnee |
| Commit automatique | Autorisation commit distincte | Release semantic-release existe mais ne provient pas du Ship Engine |
| Push automatique | Autorisation push distincte | A separer |
| Deploiement automatique | Autorisation deployment distincte | CI pousse les migrations et smoke tests; release doit etre bloquante |
| Evidence incomplete | Evidence Gate fail-closed | Documente dans MemoLibDev |
| Rollback echoue | Snapshot complet, rollback multi-fichiers teste | Deficient selon PRD |
| Cout agent non borne | Budget mission/agent/correction | Absent/non audite |

## Risques P0

### SEC-P0-01: Pas de preuve d'autorisation independante

MemoLibDev exige une validation humaine, mais aucun fichier d'approbation gateway n'a ete accessible dans le depot MemoLib.

**Impact:** risque d'approbation implicite, par l'agent ou via un workflow genere.

**Blocage:** confirmer une autorisation humaine cryptographiquement attribuable, hors-agent.

### SEC-P0-02: Continuite D5.8/D5.9 non verifiable

D5.8/D5.9 sont cites dans la PRD; les modules effectifs ne sont pas dans le depot auditable actuel.

**Impact:** un certificat peut etre cree sans garantie d'application du meme diff.

**Blocage:** inspecter les implémentations canonique et adversariales avant integration.

### SEC-P0-03: Rollback incomplet

La PRD indique que snapshot ne conserve qu'une partie de la preuve et que run_controlled_apply peut echouer sans etat determine.

**Impact:** modifications partielles ou irreversibles sur plusieurs fichiers.

**Blocage:** snapshot complet, apply transactionnel ou rollback testable pour chaque fichier.

### SEC-P0-04: Target binding insuffisant

L'extraction de chemins et la liaison cible ne sont pas suffisamment prouves.

**Impact:** substitution silencieuse de depot, branche ou fichier.

**Blocage:** parser canonique, validation des chemins, repository identity et base SHA.

## Risques P1

- SEC-P1-01: semantic-release dispose de permissions contents/write et peut produire une release apres CI.
- SEC-P1-02: le workflow security-scan accepte Trivy CRITICAL/HIGH avec exit-code 0.
- SEC-P1-03: Gemini code review est informatif, sans verdict machine independant.
- SEC-P1-04: les logs Github peuvent contenir des donnees personnelles; verifier la minimisation RGPD avant centralisation.
- SEC-P1-05: le webhook GitHub est signe mais son traitement ne deduplique pas explicitement delivery id.
- SEC-P1-06: la route sync-dossier prend un repo libre; imposer allowlist repository/canonical repository pour toute evolution.

## Propriétés de securite obligatoires

Toute mission Ship Engine doit verifier:

1. repository identity;
2. branch;
3. base commit;
4. diff canonical;
5. diff SHA-256;
6. authorized files;
7. operations autorisées;
8. risk level L0-L4;
9. authorizer identity;
10. expiration et freshess;
11. independent review;
12. independent test result;
13. apply/commit/push/deploy separated.

## Tests adverses requis avant GO

- diff change apres approbation;
- autorisation expiree;
- substitution repository;
- substitution branche;
- patch malveillant;
- modification de fichier cache;
- action cross-tenant;
- tests echoues;
- evidence manquante;
- developpeur s'approuvant lui-meme;
- commit non autorise;
- push non autorise;
- deploiement non autorise;
- rollback partiel;
- interruption pendant SUPERVISED_APPLY.

Tous les tests adverses P0 doivent echouer dans un etat securise sans effet sur la cible ou avec rollback integral.

