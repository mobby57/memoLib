# Évaluation synthétique de l'extraction

## Périmètre

Ce dispositif compare des faits structurés à des annotations synthétiques pour
trois champs : nom, type de document et date de notification. Une valeur nulle
représente une abstention. Il ne calcule aucun délai juridique et ne met pas en
service l'OCR ou l'extraction IA : les routes existantes restent désactivées.

Le corpus `src/lib/ai/extraction-eval/corpus.ts` est fictif et versionné.
Ses cas de développement et d'évaluation sont distincts, mais publics dans le
dépôt : ils ne constituent pas un jeu de validation indépendant et ne doivent
pas servir à établir une performance de production. Les annotations demandent
une revue par un professionnel avant toute utilisation pour des décisions métier.

## Rapport local

Les prédictions doivent respecter le format de
`tests/fixtures/extraction-eval/simulated-predictions.json`. Le nom de modèle
de cet exemple indique explicitement une simulation. Pour vérifier le format
et produire un rapport agrégé :

```bash
npm run test:extraction-eval
npm run eval:extraction -- tests/fixtures/extraction-eval/simulated-predictions.json
```

Le programme lit un fichier JSON local ; il ne contacte aucun modèle. Le rapport
contient uniquement les versions, l'effectif et des résultats agrégés par champ,
sans texte source ni valeurs extraites. Ne fournir que des données synthétiques :
les fichiers d'entrée ne sont pas chiffrés par cet outil.

Le rapport distingue les valeurs exactes, incorrectes, inventées, omises, les
abstentions appropriées et celles manquées. Une citation doit être présente
verbatim dans la source et contenir la valeur. La précision est le nombre de
valeurs correctes divisé par le nombre de valeurs proposées ; le rappel est
le nombre de valeurs correctes divisé par le nombre de valeurs attendues.
Les numérateurs et dénominateurs sont exposés ; un dénominateur nul produit
`null`, et les échantillons de moins de 30 cas sont signalés. Ces conventions
simples n'évaluent pas l'équivalence sémantique ou la calibration du modèle.

## Mesure ultérieure d'un modèle

Un exporteur local explicite pourra, après validation du modèle et du corpus,
produire les prédictions dans le même format, en renseignant des versions
traçables de modèle et de prompt. Le programme ne lance pas cet exporteur et ne
garantit pas la provenance des fichiers fournis. En cas d'absence de sorties,
de schéma invalide, de version incompatible ou de cas manquant, l'évaluation
échoue ; elle ne se transforme pas en succès.

Avant de fixer des seuils métier ou d'utiliser des résultats pour décider d'un
déploiement, constituer un corpus suffisamment représentatif et indépendant,
séparé par dossier et source, annoté et revu par des professionnels. Analyser
les erreurs par type de document et difficulté, les erreurs graves, les
intervalles d'incertitude et les changements de modèle ou de prompt. Le corpus
actuel est trop petit pour démontrer un taux de 99 %.

## CI et démonstration

Le workflow `extraction-eval.yml` exécute les tests déterministes et le rapport
sur prédictions simulées. Il échoue si une de ces commandes échoue ; il ne mesure
pas un modèle réel. La protection de branche doit exiger ce contrôle et la
chaîne de déploiement doit effectivement en dépendre pour qu'il bloque une
mise en production ; ce réglage externe n'est pas configuré par ces fichiers.
Le workflow principal lance aussi les tests déterministes dans son job de build.

Le sandbox `/fr/demo/extraction` ne prend que des exemples prédéfinis ; ses
résultats sont préremplis, sans appel IA, transfert ou écriture métier.
Il n'est pas un test de performance. La documentation historique du parcours
de démo peut contenir des affirmations obsolètes et ne doit pas servir de preuve.
