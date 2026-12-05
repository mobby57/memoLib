# Porte de mise en production MemoLib

Ce document decrit les controles a faire **avant** tout merge sur `main`. Un push sur `main` declenche
automatiquement `prisma migrate deploy` sur la base de production (job `migrate-production`).

## 1. Approbation obligatoire des migrations de production (GitHub)

Le job `migrate-production` de `.github/workflows/ci-cd.yml` declare `environment: production`.
Cette ligne seule ne bloque rien : il faut ajouter des relecteurs sur l'environnement.

1. GitHub > depot `memoLib` > **Settings** > **Environments** > **New environment**.
2. Nom exact : `production`.
3. Cocher **Required reviewers** et ajouter au moins une personne (pas le bot, pas un compte partage).
4. Option recommandee : **Deployment branches and tags** > *Selected branches* > `main` uniquement.
5. Option recommandee : cocher **Prevent self-review** des qu'un second relecteur existe.
6. Enregistrer.

Verification : sur un push vers `main`, le job doit rester en attente avec le message
« Waiting for review ». S'il demarre seul, l'environnement n'est pas configure : annuler l'execution.

Ne jamais ajouter de secret de production (`PRODUCTION_DATABASE_URL`) comme secret de depot : le deplacer
dans les secrets de l'environnement `production`, qui n'est lisible qu'apres approbation.

## 2. Ordre des operations

1. Pousser `fix/billing-ai-egress-ci` seulement. Le CI doit passer sans deployer ni migrer
   (les jobs `migrate-production` et `smoke-test` ne tournent que sur `main`).
2. Revoquer puis regenerer toutes les cles qui ont pu fuiter dans l'historique public : Clerk, Stripe,
   Railway, Sentry, `NEXTAUTH_SECRET`, `ENCRYPTION_MASTER_KEY`, `CRON_SECRET`, mots de passe des comptes de test.
   Attention : changer `ENCRYPTION_MASTER_KEY` rend illisibles les donnees deja chiffrees avec l'ancienne cle.
   Prevoir une migration de rechiffrement avant de la changer.
3. Creer les roles de base (section 3) sur une copie de la base de production.
4. Tester `prisma migrate deploy` sur cette copie (voir section 4).
5. Configurer l'environnement GitHub (section 1).
6. Seulement ensuite : merge sur `main`, puis approbation manuelle du job de migration.

## 3. Roles PostgreSQL

Script : `scripts/sql/create-db-roles.sql` (idempotent, mots de passe passes en parametres).

| Role | Usage | RLS |
|---|---|---|
| role de migration (proprietaire des tables) | `prisma migrate deploy` uniquement | n/a |
| `memolib_app` | requetes des utilisateurs du cabinet | soumis (`NOBYPASSRLS`) |
| `memolib_system` | crons, webhooks, taches systeme | contourne (`BYPASSRLS`) |

Execution (a faire d'abord sur une copie, jamais en premier sur la production) :

```
psql "<URL administrateur>" -v ON_ERROR_STOP=1 \
  -v dbname=<base> -v app_password="<...>" -v system_password="<...>" \
  -f scripts/sql/create-db-roles.sql
```

Teste sur une base jetable : les deux roles ne sont pas superutilisateurs, ne peuvent ni creer de table,
ni faire `TRUNCATE`, ni lire `_prisma_migrations`. Sans contexte de cabinet, `memolib_app` voit 0 ligne et
`memolib_system` voit tout. Avec `app.current_tenant`, `memolib_app` ne voit que son cabinet.

### Pre-requis code avant de brancher `memolib_app` en production

**Ne pas changer `DATABASE_URL` vers `memolib_app` tant que ces points ne sont pas traites** :

- L'application n'utilise aujourd'hui qu'un seul client Prisma. `getSystemPrisma()` renvoie le meme client.
  Il faut un second client branche sur `SYSTEM_DATABASE_URL` (`memolib_system`) pour les crons et webhooks.
- Une centaine de fichiers lisent des tables protegees (`Dossier`, `Client`, `Email`, `Facture`, `AuditLog`...)
  avec le client simple, sans contexte de cabinet. Sous `memolib_app` ils renverraient 0 ligne.
  Les passer sur `getSecurePrisma` / `withTenantContext`, ou sur le client systeme quand c'est voulu.
- 16 tables portant un `tenantId` n'ont pas de RLS (dont `Draft`, `EmailAccount`, `Proof`, `CalendarEvent`).
  Le role `memolib_app` seul ne les isole pas : l'isolation y repose sur le code.
- Verifier d'abord toute la suite `e2e/metier` avec `DATABASE_URL` sur `memolib_app` et une base migree par
  `prisma migrate deploy` (pas `db push`).

## 4. Test de migration sur une copie

1. Restaurer une sauvegarde de production dans une base locale jetable (jamais la production elle-meme).
2. `DATABASE_URL=<copie> npx prisma migrate status` : lire l'etat avant d'appliquer.
3. Si la copie a ete creee par `db push`, `migrate deploy` echoue avec P3005 : il faut un `baseline`
   documente (`prisma migrate resolve --applied <migration>`) valide migration par migration.
4. `DATABASE_URL=<copie> npx prisma migrate deploy`, puis rejouer les tests d'isolation.
5. Ne pas appliquer une migration generee par `prisma migrate diff` telle quelle : elle supprimerait les tables
   `_ClientDossierTenantLookup` et `_InvitationTenantLookup`, dont la RLS depend.
