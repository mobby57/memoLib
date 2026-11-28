# SHIP ENGINE — Conception d'integration

Date: 26 novembre 2026
Mode: READ_ONLY
Mission: MDEV-SHIP-ENGINE-001

## Objectif

Ajouter huit composants de controle sans modifier les principes locaux-first, fail-closed et humain-independant de MemoLibDev.

## Composants

### PR Analyzer

Responsabilites:

- lire une PR via le seul provider GitHub configure;
- produire les fichiers modifies, hunks, metadata, base SHA et head SHA;
- compter les secrets, imports dangereux, migrations, chemins auth/RLS/deploiement;
- produire un rapport sourcé sans modifier le depot.

Premier provider: interface abstraite pour GitHub. Claude Ship, Gemini ou autres LLM restent optionnels.

### Risk Engine

Classification deterministe:

- L0 documentation;
- L1 modification mineure;
- L2 fonction métier;
- L3 auth, securite ou RLS;
- L4 infrastructure, donnees ou migration critique.

Toute classe devient une entree, pas une conclusion du fournisseur IA. L3/L4 impose une validation humaine.

### Patch Generator

Produit uniquement un diff dans un workspace. Aucun write dans la cible en mode PROPOSE.

Sorties obligatoires:

- repository identity;
- branch;
- base commit;
- head/working commit;
- canonical diff;
- diff SHA-256;
- modified files;
- test plan;
- risk level;
- agent identity.

### Evidence Engine

Produit un certificat D5.8 pour l'autorisation et un D5.9 pour l'application effective.

Avant chaque validation:

- recalcul du canonical diff;
- recalcul du diff SHA-256;
- verification repository/branch/base commit;
- verification liste exacte des fichiers;
- verification expiration;
- verification resultat test independant.

Une divergence invalide automatiquement le certificat.

### Approval Gateway

Ne doit accepter que:

- un authorizeur humain identifie;
- un périmètre explicite;
- un niveau de risque;
- un diff lie;
- une expiration;
- une cible exacte.

Aucun agent, reviewer IA ou user du meme flux ne peut approuver sa propre proposition.

### Independent Tester

Execute apres le patch propose:

- tests unitaires;
- typecheck/lint;
- migrations sur base jetable;
- tests securite;
- tests adverses;
- cross-tenant;
- comparaison avant/apres.

Le tester doit utiliser une identité et des ressources distinctes du Patch Generator.

### Release Guard

Separe quatre autorisations:

1. appliquer le patch;
2. committer;
3. pousser;
4. déployer.

Il maintient par defaut:

- apply interdit hors D5.9;
- commit interdit sans autorisation;
- push interdit sans autorisation;
- production interdite sans GO humain.

MemoLib peut reutiliser son CI, mais ne doit pas lui deleguer l'approbation metier.

### Cost Monitor

Lie a chaque mission:

- budget agent;
- budget mission;
- nombre maximal de propositions;
- seuil d'arret;
- cout observe;
- raison d'arret.

## Liaison MemoLib/MemoLibDev

MemoLib fournit les surfaces produit utiles:

- API GitHub;
- webhook signee;
- audit trail;
- CI/CD;
- template PR;
- smoke tests.

MemoLibDev reste le control plane:

- analyse;
- classification;
- proposition;
- evidence;
- approbation;
- application;
- test independant;
- release.

MemoLib ne recoit une modification qu'après preuve de binding et autorisation MemoLibDev.

## Mode observe

Phase initiale recommandee:

- analyzer la PR;
- produire L0-L4;
- proposer verdict;
- ne pas modifier;
- ne pas approuver;
- comparer avec les humains;
- mesurer les ecarts.

## Architecture logique

```text
GitHub PR
  -> PR Analyzer
  -> Risk Engine
  -> Patch Generator (workspace)
  -> Evidence Engine
  -> Independent Tester
  -> Approval Gateway (humain)
  -> D5.9 Controlled Apply
  -> Independent Verification
  -> Release Guard
  -> Commit / Push / Deploy (autorisations séparées)
```

Un agent ne possede ni le certificate private key ni une autorisation automatique de transition suivante.

