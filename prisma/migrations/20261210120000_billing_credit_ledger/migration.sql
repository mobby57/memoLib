-- Credits de facturation (desistement client) et journal de facturation en ajout seul.
-- Migration additive : deux nouvelles tables, aucune donnee existante modifiee.

-- ---------------------------------------------------------------------------
-- BillingCredit
-- ---------------------------------------------------------------------------
CREATE TABLE "BillingCredit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "sourceDossierId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "consumedByDossierId" TEXT,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingCredit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BillingCredit_status_check" CHECK ("status" IN ('AVAILABLE', 'CONSUMED')),
    -- Un credit consomme porte toujours le dossier et la date de consommation, et seulement lui.
    CONSTRAINT "BillingCredit_consumption_check" CHECK (
      ("status" = 'CONSUMED' AND "consumedByDossierId" IS NOT NULL AND "consumedAt" IS NOT NULL)
      OR
      ("status" = 'AVAILABLE' AND "consumedByDossierId" IS NULL AND "consumedAt" IS NULL)
    ),
    -- Un dossier ne peut pas consommer le credit qu'il a lui-meme genere.
    CONSTRAINT "BillingCredit_not_self_check" CHECK (
      "consumedByDossierId" IS NULL OR "consumedByDossierId" <> "sourceDossierId"
    )
);

-- Un seul credit par dossier d'origine (aucun double credit).
CREATE UNIQUE INDEX "BillingCredit_tenantId_sourceDossierId_key" ON "BillingCredit"("tenantId", "sourceDossierId");
-- Un dossier ne consomme qu'un seul credit (les NULL ne se comparent pas : credits disponibles non concernes).
CREATE UNIQUE INDEX "BillingCredit_tenantId_consumedByDossierId_key" ON "BillingCredit"("tenantId", "consumedByDossierId");
CREATE INDEX "BillingCredit_tenantId_status_idx" ON "BillingCredit"("tenantId", "status");

ALTER TABLE "BillingCredit"
  ADD CONSTRAINT "BillingCredit_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Un credit ne change d'etat que dans un sens (AVAILABLE -> CONSUMED), ses attributs d'origine sont
-- immuables, et un credit consomme ne peut plus etre modifie ni supprime (sauf avec le cabinet).
-- Cela empeche de reinitialiser un credit consomme, ou de le supprimer puis de le recreer pour le meme dossier.
CREATE FUNCTION "billing_credit_guard"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'CONSUMED'
       AND EXISTS (SELECT 1 FROM "Tenant" WHERE "id" = OLD."tenantId") THEN
      RAISE EXCEPTION 'BillingCredit consomme : suppression interdite'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  IF NEW."tenantId" <> OLD."tenantId"
     OR NEW."sourceDossierId" <> OLD."sourceDossierId"
     OR NEW."createdAt" <> OLD."createdAt" THEN
    RAISE EXCEPTION 'BillingCredit : tenantId, sourceDossierId et createdAt sont immuables'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD."status" = 'CONSUMED' THEN
    RAISE EXCEPTION 'BillingCredit consomme : modification interdite'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "BillingCredit_guard"
  BEFORE UPDATE OR DELETE ON "BillingCredit"
  FOR EACH ROW EXECUTE FUNCTION "billing_credit_guard"();

ALTER TABLE "BillingCredit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BillingCredit" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "BillingCredit";
CREATE POLICY tenant_isolation_policy ON "BillingCredit"
  FOR ALL TO PUBLIC
  USING ("tenantId" = NULLIF(current_setting('app.current_tenant', true), ''))
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant', true), ''));

-- ---------------------------------------------------------------------------
-- BillingLedger : ajout seul
-- ---------------------------------------------------------------------------
CREATE TABLE "BillingLedger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "dossierId" TEXT,
    "creditId" TEXT,
    "actorUserId" TEXT,
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingLedger_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "BillingLedger_event_check" CHECK (
      "event" IN ('BILLED', 'CREDIT_ISSUED', 'CREDIT_CONSUMED', 'DOSSIER_CANCELLED', 'CREDIT_DENIED', 'RECONCILED')
    )
);

CREATE INDEX "BillingLedger_tenantId_createdAt_idx" ON "BillingLedger"("tenantId", "createdAt");
CREATE INDEX "BillingLedger_tenantId_dossierId_idx" ON "BillingLedger"("tenantId", "dossierId");

-- Interdit UPDATE, DELETE et TRUNCATE aux roles applicatifs, y compris ceux qui contournent la RLS.
-- Limite connue : le proprietaire de la table (role de migration) et les superutilisateurs peuvent desactiver
-- ou supprimer le trigger (ALTER TABLE ... DISABLE TRIGGER, DROP TRIGGER). Les roles applicatifs ne doivent
-- jamais etre proprietaires de ces tables (voir scripts/sql/create-db-roles.sql).
CREATE FUNCTION "billing_ledger_append_only"() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'BillingLedger est en ajout seul : % interdit', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "BillingLedger_no_update_delete"
  BEFORE UPDATE OR DELETE ON "BillingLedger"
  FOR EACH ROW EXECUTE FUNCTION "billing_ledger_append_only"();

CREATE TRIGGER "BillingLedger_no_truncate"
  BEFORE TRUNCATE ON "BillingLedger"
  FOR EACH STATEMENT EXECUTE FUNCTION "billing_ledger_append_only"();

-- RLS : lecture et insertion dans son cabinet, aucune politique UPDATE ni DELETE.
ALTER TABLE "BillingLedger" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BillingLedger" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ledger_select_policy ON "BillingLedger";
DROP POLICY IF EXISTS ledger_insert_policy ON "BillingLedger";
CREATE POLICY ledger_select_policy ON "BillingLedger"
  FOR SELECT TO PUBLIC
  USING ("tenantId" = NULLIF(current_setting('app.current_tenant', true), ''));
CREATE POLICY ledger_insert_policy ON "BillingLedger"
  FOR INSERT TO PUBLIC
  WITH CHECK ("tenantId" = NULLIF(current_setting('app.current_tenant', true), ''));

-- Retire aussi les droits UPDATE/DELETE/TRUNCATE aux roles applicatifs s'ils existent deja
-- (scripts/sql/create-db-roles.sql les accorde par defaut sur toutes les tables).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memolib_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "BillingLedger" FROM memolib_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'memolib_system') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "BillingLedger" FROM memolib_system;
  END IF;
END
$$;
