# SHIP ENGINE — Feuille de route

Date: 26 novembre 2026
Mode: READ_ONLY
Mission: MDEV-SHIP-ENGINE-001

## Recommandation

**NO-GO implementation immediate**.

Premier objectif: fermer les quatre P0 identifies dans la revue de securite. Apres correction et validation independantes, ouvrir un prototype synthétique.

## Phase 0 — Blocages

1. Identifier le depot MemoLibDev canonique.
2. Inspecter les implementations D5.8, D5.9, d59_controlled_apply et memolib_safe_apply.
3. Corriger le rollback multi-fichiers.
4. Corriger run_controlled_apply pour couvrir exceptions, timeout et interruption.
5. Renforcer l'extraction des chemins et l'exclusion des fichiers hors scope.

Critere de sortie: une implementation unique, auditable, avec preuves du rollback.

## Phase 1 — Observe Mode

Composants:

- PR Analyzer;
- Risk Engine deterministe;
- rapport Evidence;
- comparaison humaine;
- metriques de consommation.

Autorisé: lecture des PR synthétiques ou repositories jetables.

Interdit:

- modification;
- approbation;
- commit;
- push;
- migration;
- déploiement;
- accès aux données MemoLib production.

Critere de sortie: performance comparee, faux positifs/negatifs, absence de substitution silencieuse.

## Phase 2 — Patch Proposal

Composants:

- Patch Generator;
- Evidence Engine;
- canonical diff;
- sandbox;
- Independent Tester;
- Approval Gateway manuelle.

Prérequis:

- dépôts synthétiques;
- diff fixtures;
- bases jetables;
- autorisation humaine explicite;
- budget fini.

Critere de sortie: tous les tests adverses P0 passent.

## Phase 3 — Controlled Apply

Prérequis:

- rollback complet valide;
- D5.8/D5.9 continus;
- tests independants;
- release guard actif;
- audit trail immuable;
- autorisations apply/commit/push/deploy séparées.

Commencer seulement sur un depot non production.

Critere de sortie: preuve des alterations exactes, verification avant/après, rollback integral en cas d'échec.

## Phase 4 — Integration MemoLib pilote

Uniquement après GO humain:

- passer le pipeline MemoLib en observe;
- utiliser un dépôt de test;
- relier la PR au certificat D5.8;
- exiger D5.9 avant apply;
- maintenir CI/CD MemoLib comme gate independante;
- ne jamais laisser semantic-release devenir une autorisation de modification.

Aucune donnée production, volume database ou tenant reel n'est utilisé.

## Incompatibilites potentielles

- Semantic Release dispose déjà d'ecriture contents/write, donc les roles GitHub doivent etre restreints et une separation explicite definie.
- La CI Trivy n'est pas bloquante sur les alertes CRITICAL/HIGH.
- Le webhook GitHub confirme actuellement la signature, pas une deduplication par delivery ID.
- La route sync-dossier ne fournit pas de politique de repository allowlist.
- Le code MemoLibDev historique peut contenir plus de voies d'écriture que la PRD ne couvre.
- L'architecture des tokens OAuth MemoLib doit être séparee des credentials internes MemoLibDev.

## Ordre d'implementation

1. fixer P0 sécurité;
2. implementer repository/diff/branch binding;
3. implementer Evidence Engine;
4. implementer Independent Tester;
5. implementer Approval Gateway;
6. implementer D5.9 controlled apply;
7. implementer rollback;
8. implementer Release Guard;
9. implementer Cost Monitor;
10. ouvrir Observe Mode;
11. activer le prototype;
12. demander GO pilote MemoLib.

## Rapport GO/NO-GO

### GO reel

- depot canonique identifié;
- implementations D5.8/D5.9 auditées;
- rollback integral teste;
- target binding reproductible;
- self-approval bloque;
- tests adverses P0 en vert;
- autorisations apply/commit/push/deploy séparées;
- humain habilite et tracé;
- données MemoLib isolées.

### NO-GO

- preuve D5.9 incomplete;
- snapshot partiel;
- path traversal possible;
- repository/branch/diff non lié;
- test independant absent;
- semantic-release ou CI peut contourner l'autorisation;
- rollback non testé;
- budget absent;
- exigence production pendant le prototype.
