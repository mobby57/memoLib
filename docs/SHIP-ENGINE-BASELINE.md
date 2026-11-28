# SHIP ENGINE — Baseline d'audit

Date: 26 novembre 2026
Mode: READ_ONLY
Mission: MDEV-SHIP-ENGINE-001

## Synthese

L'audit confirme deux bases distinctes:

- MemoLib contient des integrations GitHub, des workflows CI/CD, un poste d'audit SHA-256, des controles pre/post-deploiement et une revue IA sur les PR.
- MemoLibDev contient une architecture documentee autour des modes READ_ONLY, PROPOSE, SANDBOX et SUPERVISED_APPLY, ainsi que D5.8/D5.9. Plusieurs garanties sont mentionnees comme partielles ou a auditer dans les documents disponibles.

## MemoLib — Etat confirme

### Integration GitHub

- Un webhook HMAC SHA-256 verifie la signature et traite push, pull_request, issues et ping dans src/app/api/webhooks/github/route.ts.
- L'application peut agir pour un utilisateur GitHub apres session NextAuth et token OAuth dans src/lib/github/user-client.ts.
- Les actions utilisateur incluent issues, commentaires, mises a jour, deploiements et PR dans src/lib/github/user-actions.ts.
- Une route synchronise un dossier avec une issue GitHub tout en limitant l'acces au tenant courant dans src/app/api/github/sync-dossier/route.ts.

Constat: l'integration est operationnelle pour le domaine MemoLib, mais aucun enchainement n'est visible reliant une revue, une autorisation D5.8 ou une application controlee.

### CI/CD

- Le workflow ci-cd.yml execute lint, typecheck, tests, build, image Docker, migrations Prisma et smoke test.
- Le workflow release.yml utilise workflow_run puis semantic-release avec ecriture contents/issues/pull-requests.
- Gemini Code Review commente les PR avec severite, mais ne bloque pas clairement la fusion.
- Les migrations production sont executees a partir d'un push sur main.

Constat: le pipeline fournit des gates techniques, mais l'existence d'une verification requise pour toutes les migrations/sensibilites doit etre confirmee par la configuration GitHub.

### Audit et rollback

- AuditLog contient previousHash/hash SHA-256 dans prisma/schema.prisma.
- src/lib/security/audit-trail.ts construit une chaine SHA-256 et conserve la preuve tenant/user/action/resource.
- scripts/pre-deploy-check.js effectue une verification pre-deploiement locale.
- scripts/post-deploy-health-check.js verifie application, auth, headers, HSTS et rate limiting apres deploiement.
- Le template PR impose des preuves CI, securite, risques et rollback.

Constat: ces mecanismes sont utiles comme evidence, mais ne constituent pas encore une Evidence Engine MemoLibDev liee a repository/branch/base commit/diff.

## MemoLibDev — Etat documente

La PRD confirme l'architecture cible:

- Lecture seule READ_ONLY.
- Proposition dans un workspace isolement.
- Test en SANDBOX.
- SUPERVISED_APPLY avec binding du diff.
- Certificat D5.8.
- Certificat D5.9 partiel.
- Evidence resolver/gate.
- SHA-256 du diff et de la cible.
- Rollback prevu, mais signale incomplet.

La PRD signale explicitement:

- rollback incomplet;
- extraction de chemins fragile;
- run_controlled_apply sans try/catch robustement documente;
- plus de 200 fichiers Python racine dans le labo historique;
- provenance D5.9 partielle;
- dossier canonique encore a clarifier;
- tests adverses partiels.

## Matrice d'existence

| Capacite | MemoLib | MemoLibDev | Etat |
|---|---|---|---|
| Analyse PR | Workflow Gemini | PR Analyzer documente | Partiel |
| Classification risque | Prompt dans Gemini | Risk Engine propose | Absent/non audite |
| Patch propose | Non confirme | PROPOSE documente | Partiel |
| Evidence/Diff SHA | Audit generic | Evidence engine/D5.8 | Partiel |
| Approbation humaine | Hors pipeline | Requise par D5.8 | Partiel |
| Verification independante | CI/tests | Tester propose | Partiel |
| Rollback | Instructions/templates | Documente incomplet | Deficient |
| Release separation | CI et release separes | Apply/commit/deploy distincts | Non integre |
| Cost monitor | Non trouve | Budget guard propose | Absent |
| Fonctionnement fournisseur-agnotique | OAuth/integrations locales | Ollama + providers opt-in | Architecture a consolider |

## Elements non verifiables

Les chemins v3 et canonique MemoLibDev sont hors du depot actuel accessible. L'audit n'a donc pas pu confirmer les implementations effectives de D5.8, D5.9, d59_controlled_apply, memolib_safe_apply, Evidence resolver ou rollback.

Ce document ne presuppose pas l'existence d'une protection uniquement parce qu'elle est presente dans une PRD.

