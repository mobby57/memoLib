-- =============================================================================
-- MemoLib : roles PostgreSQL applicatifs
--
--   memolib_app     utilisateurs du cabinet. SOUMIS a la RLS (NOBYPASSRLS).
--   memolib_system  crons, webhooks, taches systeme. BYPASSRLS : lit tous les cabinets.
--
-- Le proprietaire des tables (role de migration) reste distinct et ne sert qu'a `prisma migrate`.
--
-- NE JAMAIS executer ce script sur la production sans l'avoir teste sur une copie.
-- Il est idempotent : relancable sans effet de bord (les mots de passe sont remplaces).
--
-- Usage (mots de passe fournis a l'execution, jamais ecrits dans le depot) :
--   psql "<URL administrateur>" -v ON_ERROR_STOP=1 \
--        -v dbname=<nom_de_la_base> \
--        -v app_password="<mot de passe app>" \
--        -v system_password="<mot de passe system>" \
--        -f scripts/sql/create-db-roles.sql
-- =============================================================================

\if :{?dbname}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Variable manquante : -v dbname=...'; END $$;
\endif
\if :{?app_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Variable manquante : -v app_password=...'; END $$;
\endif
\if :{?system_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Variable manquante : -v system_password=...'; END $$;
\endif

-- Creation des roles s'ils n'existent pas (attributs fixes ensuite par ALTER ROLE).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memolib_app') THEN
    CREATE ROLE memolib_app LOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memolib_system') THEN
    CREATE ROLE memolib_system LOGIN;
  END IF;
END
$$;

-- Attributs : aucun des deux n'est superutilisateur, ne cree de base ni de role.
ALTER ROLE memolib_app    NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
ALTER ROLE memolib_system NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS   PASSWORD :'system_password';

-- Acces a la base et au schema (aucun droit de creation d'objets).
GRANT CONNECT ON DATABASE :"dbname" TO memolib_app, memolib_system;
GRANT USAGE ON SCHEMA public TO memolib_app, memolib_system;
REVOKE CREATE ON SCHEMA public FROM memolib_app, memolib_system;

-- Droits sur les donnees : lecture et ecriture, ni TRUNCATE, ni REFERENCES, ni TRIGGER, ni DDL.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO memolib_app, memolib_system;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO memolib_app, memolib_system;

-- Les tables creees plus tard par les migrations heritent des memes droits
-- (applicable au role qui execute ce script : doit etre le role de migration / proprietaire).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO memolib_app, memolib_system;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO memolib_app, memolib_system;

-- Journal de facturation en ajout seul : aucun droit de modification ni de suppression, meme si le GRANT
-- global ci-dessus vient de les accorder (la table n'existe qu'apres la migration 20261210120000_billing_credit_ledger).
DO $$
BEGIN
  IF to_regclass('public."BillingLedger"') IS NOT NULL THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."BillingLedger" FROM memolib_app, memolib_system;
  END IF;
END
$$;

-- Table technique de Prisma : jamais accessible a l'application.
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public._prisma_migrations FROM memolib_app, memolib_system;
  END IF;
END
$$;

-- Controle final : affiche les attributs obtenus (verifier : app = false/false, system = false/true).
SELECT rolname, rolsuper AS superuser, rolbypassrls AS bypass_rls, rolcanlogin AS login
FROM pg_roles
WHERE rolname IN ('memolib_app', 'memolib_system')
ORDER BY rolname;
