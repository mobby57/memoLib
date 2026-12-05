/**
 * File d'approbation humaine des emails automatiques destines aux clients.
 *
 * Regle MemoLib : aucun email automatique vers un client (relance, rappel,
 * mise en demeure, workflow) ne part sans qu'un avocat du cabinet l'approuve.
 * Les crons et workflows appellent `queueClientEmail`, jamais `sendEmail`.
 */

import crypto from 'crypto';
import prisma from '@/lib/prisma';
import { sendEmail } from '@/lib/email/email-service';
import { logger } from '@/lib/logger';

export interface QueueClientEmailInput {
  tenantId: string;
  source: string;
  to: string;
  subject: string;
  html: string;
  text?: string;
  dossierId?: string | null;
  /** Cle d'unicite metier (ex. `facture:<id>:first`). Evite les doublons a chaque passage du cron. */
  dedupeKey?: string;
  expiresAt?: Date | null;
}

export interface QueueResult {
  queued: boolean;
  duplicate: boolean;
  approvalId?: string;
}

function defaultDedupeKey(i: QueueClientEmailInput): string {
  return crypto
    .createHash('sha256')
    .update([i.source, i.dossierId ?? '', i.to.toLowerCase(), i.subject].join('|'))
    .digest('hex');
}

/** Met un email client en attente d'approbation. N'envoie rien. */
export async function queueClientEmail(input: QueueClientEmailInput): Promise<QueueResult> {
  const dedupeKey = input.dedupeKey ?? defaultDedupeKey(input);

  const existing = await prisma.outboundEmailApproval.findFirst({
    where: { tenantId: input.tenantId, dedupeKey },
    select: { id: true },
  });
  if (existing) return { queued: false, duplicate: true, approvalId: existing.id };

  try {
    const created = await prisma.outboundEmailApproval.create({
      data: {
        tenantId: input.tenantId,
        dossierId: input.dossierId ?? null,
        source: input.source,
        toEmail: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text ?? null,
        dedupeKey,
        expiresAt: input.expiresAt ?? null,
      },
      select: { id: true },
    });
    return { queued: true, duplicate: false, approvalId: created.id };
  } catch (error) {
    // Course entre deux passages : la contrainte unique (tenantId, dedupeKey) l'a arretee.
    logger.warn('Email client deja en file', { tenantId: input.tenantId, source: input.source });
    return { queued: false, duplicate: true };
  }
}

export type ApprovalOutcome =
  | { ok: true; status: 'SENT' }
  | { ok: false; reason: 'NOT_FOUND' | 'EXPIRED' | 'SEND_FAILED'; detail?: string };

/** Approuve puis envoie. Reserve l'enregistrement de facon atomique pour eviter un double envoi. */
export async function approveOutboundEmail(
  id: string,
  tenantId: string,
  approverUserId: string
): Promise<ApprovalOutcome> {
  const item = await prisma.outboundEmailApproval.findFirst({ where: { id, tenantId, status: 'PENDING' } });
  if (!item) return { ok: false, reason: 'NOT_FOUND' };

  if (item.expiresAt && item.expiresAt.getTime() < Date.now()) {
    await prisma.outboundEmailApproval.updateMany({
      where: { id, tenantId, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    return { ok: false, reason: 'EXPIRED' };
  }

  // Reservation atomique : un seul appel passe de PENDING a SENT.
  const claimed = await prisma.outboundEmailApproval.updateMany({
    where: { id, tenantId, status: 'PENDING' },
    data: { status: 'SENT', decidedBy: approverUserId, decidedAt: new Date() },
  });
  if (claimed.count === 0) return { ok: false, reason: 'NOT_FOUND' };

  const result = await sendEmail({
    to: item.toEmail,
    subject: item.subject,
    html: item.html,
    text: item.text ?? undefined,
  });

  if (!result.success) {
    await prisma.outboundEmailApproval.updateMany({
      where: { id, tenantId },
      data: { status: 'FAILED', sendError: result.error ?? 'Erreur inconnue' },
    });
    return { ok: false, reason: 'SEND_FAILED', detail: result.error };
  }

  await prisma.outboundEmailApproval.updateMany({
    where: { id, tenantId },
    data: { sentAt: new Date() },
  });
  return { ok: true, status: 'SENT' };
}

export async function rejectOutboundEmail(
  id: string,
  tenantId: string,
  approverUserId: string,
  reason?: string
): Promise<boolean> {
  const res = await prisma.outboundEmailApproval.updateMany({
    where: { id, tenantId, status: 'PENDING' },
    data: {
      status: 'REJECTED',
      decidedBy: approverUserId,
      decidedAt: new Date(),
      rejectionReason: reason?.slice(0, 500) ?? null,
    },
  });
  return res.count > 0;
}
