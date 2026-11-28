# Instructions de revue de code GitHub Copilot - MemoLib

## Langue et style
- Répondre en français pour toutes les revues de code
- Utiliser un ton professionnel et constructif

## Sécurité et conformité
- Vérifier la conformité RGPD (pas de logs de données personnelles)
- Valider l'absence de credentials en dur
- Vérifier les headers de sécurité (CSP, HSTS)
- Valider l'authentification et les permissions sur les routes API

## Architecture Next.js
- Privilégier les Server Components par défaut
- Utiliser "use client" uniquement si nécessaire (hooks, événements)
- Valider la structure App Router (app/ directory)
- Vérifier les imports de chemins absolus (@/)

## Base de données et Prisma
- Valider les transactions pour les opérations multiples
- Vérifier la gestion des erreurs Prisma
- S'assurer de la fermeture des connexions

## Performance
- Éviter les nested ternary operators
- Privilégier la lisibilité sur la concision
- Vérifier les dépendances inutiles dans useEffect
- Valider le lazy loading des composants lourds

## TypeScript
- Éviter les `any`, privilégier les types stricts
- Valider la cohérence des interfaces
- Vérifier les null checks

## Tests
- Suggérer des tests pour la logique métier critique
- Valider la couverture des edge cases

## Développement sûr
- Vérifier les versions réellement installées et les scripts avant de supposer la stack ou de modifier des dépendances ; ne pas lancer `npm audit fix --force` sans analyser les changements majeurs.
- Privilégier les modifications ciblées aux remplacements globaux de JSX/TSX.
- Avant de proposer un commit, exécuter `npx tsc --noEmit` et `npm run build` lorsque l'environnement le permet ; signaler explicitement tout échec ou commande non exécutée.
- Ne jamais copier d'identifiants, de mots de passe, de codes OTP ou de données personnelles dans les instructions, tests ou logs.
- Vérifier l'authentification, les permissions et l'isolation du tenant pour chaque opération concernée ; utiliser les helpers transactionnels de contexte tenant quand la RLS l'exige. Un filtre seul ne remplace pas le contexte RLS.
- Traiter `prisma db push` et les migrations comme des modifications de schéma, pas comme des diagnostics en lecture seule ; vérifier la cible et obtenir les autorisations nécessaires avant toute exécution.
- Ne pas supposer que le middleware peut laisser passer toutes les API ni que les documents sont chiffrés côté client : vérifier le code et les garanties réelles.
- Pour les données non structurées, conserver le flux adaptation, brouillon structuré, validation humaine, puis action métier. Ne pas présenter une échéance générée par IA comme une règle juridique validée.
