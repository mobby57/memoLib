-- Facturation à l'usage: un dossier est facturé une seule fois, après soumission de l'intake client.
ALTER TABLE "Dossier" ADD COLUMN IF NOT EXISTS "clientCompletedAt" TIMESTAMP(3);
ALTER TABLE "Dossier" ADD COLUMN IF NOT EXISTS "billedAt" TIMESTAMP(3);
