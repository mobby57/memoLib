-- File d'approbation humaine des emails automatiques destines aux clients.
-- Migration additive : une nouvelle table, aucune donnee existante modifiee.

CREATE TABLE "OutboundEmailApproval" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "dossierId" TEXT,
    "source" TEXT NOT NULL,
    "toEmail" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "text" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "dedupeKey" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "sentAt" TIMESTAMP(3),
    "sendError" TEXT,

    CONSTRAINT "OutboundEmailApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OutboundEmailApproval_tenantId_dedupeKey_key" ON "OutboundEmailApproval"("tenantId", "dedupeKey");
CREATE INDEX "OutboundEmailApproval_tenantId_status_idx" ON "OutboundEmailApproval"("tenantId", "status");
CREATE INDEX "OutboundEmailApproval_tenantId_requestedAt_idx" ON "OutboundEmailApproval"("tenantId", "requestedAt");

ALTER TABLE "OutboundEmailApproval"
  ADD CONSTRAINT "OutboundEmailApproval_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
