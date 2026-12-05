-- Relation Dossier -> DossierChecklistItem (checklistItems).
-- La table existait sans cle etrangere : le client Prisma ne pouvait pas
-- resoudre `checklistItems`, et les routes de checklist repondaient 500.

-- Lignes orphelines : sans dossier parent, la contrainte ne peut pas etre posee.
DELETE FROM "DossierChecklistItem" i
WHERE NOT EXISTS (SELECT 1 FROM "Dossier" d WHERE d."id" = i."dossierId");

ALTER TABLE "DossierChecklistItem"
  ADD CONSTRAINT "DossierChecklistItem_dossierId_fkey"
  FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
