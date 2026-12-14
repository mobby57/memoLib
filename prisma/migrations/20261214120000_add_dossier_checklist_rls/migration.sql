-- Enforce tenant isolation on checklist items and validate their parent dossier.
ALTER TABLE "DossierChecklistItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DossierChecklistItem" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "DossierChecklistItem";
CREATE POLICY tenant_isolation_policy ON "DossierChecklistItem"
  FOR ALL
  TO PUBLIC
  USING (
    "tenantId" = NULLIF(current_setting('app.current_tenant', true), '')
    AND EXISTS (
      SELECT 1
      FROM "Dossier"
      WHERE "Dossier"."id" = "DossierChecklistItem"."dossierId"
        AND "Dossier"."tenantId" = NULLIF(current_setting('app.current_tenant', true), '')
    )
  )
  WITH CHECK (
    "tenantId" = NULLIF(current_setting('app.current_tenant', true), '')
    AND EXISTS (
      SELECT 1
      FROM "Dossier"
      WHERE "Dossier"."id" = "DossierChecklistItem"."dossierId"
        AND "Dossier"."tenantId" = NULLIF(current_setting('app.current_tenant', true), '')
    )
  );
