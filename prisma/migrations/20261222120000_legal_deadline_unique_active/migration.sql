-- Une seule echeance active par dossier et par type, sauf pour les types
-- pouvant legitimement se cumuler (liste miroir de TYPES_MULTIPLES_AUTORISES
-- dans src/app/api/legal-deadlines/route.ts).
--
-- Index partiel : Prisma ne sait pas l'exprimer dans schema.prisma (@@unique sans WHERE).
-- Ne pas ajouter de @@unique au schema, sous peine de migration concurrente.
--
-- Actif = statut hors COMPLETED et CANCELLED (SUSPENDED reste actif).
-- Echoue si des doublons actifs existent deja : les traiter avant le deploiement.
--
-- Rollback : DROP INDEX "LegalDeadline_dossier_type_active_key";

CREATE UNIQUE INDEX "LegalDeadline_dossier_type_active_key"
ON "LegalDeadline" ("dossierId", "type")
WHERE "status" NOT IN ('COMPLETED', 'CANCELLED')
  AND "type" NOT IN (
    'CUSTOM',
    'RETENTION',
    'CONVOCATION_AUDIENCE',
    'PRODUCTION_PIECES',
    'REPONSE_PREFECTURE',
    'EXECUTION_DECISION'
  );
