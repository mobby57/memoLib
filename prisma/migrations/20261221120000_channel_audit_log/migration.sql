-- Journal d'audit des canaux (src/lib/multichannel/audit-service.ts).
-- Avant cette migration, le service ecrivait dans "AuditLog" avec des colonnes qui n'y existent pas
-- (channel, actorType, details...) et une action hors de l'enum AuditAction : l'ecriture echouait.
-- Migration additive : une nouvelle table, aucune donnee existante modifiee.
-- SQL genere par `prisma migrate diff` (schema HEAD vers schema modifie).

-- CreateTable
CREATE TABLE "ChannelAuditLog" (
    "id" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tenantId" TEXT,
    "action" TEXT NOT NULL,
    "channel" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "clientId" TEXT,
    "details" JSONB NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "hash" TEXT NOT NULL,
    "previousHash" TEXT,

    CONSTRAINT "ChannelAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChannelAuditLog_tenantId_timestamp_idx" ON "ChannelAuditLog"("tenantId", "timestamp");

-- CreateIndex
CREATE INDEX "ChannelAuditLog_clientId_idx" ON "ChannelAuditLog"("clientId");

-- CreateIndex
CREATE INDEX "ChannelAuditLog_action_idx" ON "ChannelAuditLog"("action");

-- CreateIndex
CREATE INDEX "ChannelAuditLog_timestamp_idx" ON "ChannelAuditLog"("timestamp");
