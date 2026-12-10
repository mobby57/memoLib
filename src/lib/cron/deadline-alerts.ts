import { prisma, withTenantContextTransaction } from '@/lib/prisma';
import { randomUUID } from 'crypto';
import { sendEmail, emailTemplates } from '@/lib/email/email-service';
import { logger } from '@/lib/logger';

type PendingEmail = { to: string; subject: string; html: string };
type AlertFlag = 'alertJ7Sent' | 'alertJ3Sent' | 'alertJ1Sent';
type QueuedEmail = PendingEmail & { deadlineId: string; flag: AlertFlag };
// 'queued' : email en file, drapeau pose apres envoi reussi
// 'recent' : tentative deja enregistree il y a moins de 2h, on retentera plus tard
// 'no-mail': rien a envoyer (pas de destinataire), drapeau pose tout de suite
type AlertOutcome = 'queued' | 'recent' | 'no-mail';

const ACTIVE_STATUSES = ['PENDING', 'APPROACHING', 'URGENT', 'CRITICAL'] as const;
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 24 * 60 * 60 * 1000);

export async function checkDeadlineAlerts() {
  const tenants = await prisma.tenant.findMany({ where: { status: 'active' }, select: { id: true } });

  for (const { id: tenantId } of tenants) {
    const outbox: QueuedEmail[] = [];
    await withTenantContextTransaction(tenantId, async (tx) => {
      const now = new Date();
      const j7 = addDays(now, 7);
      const j3 = addDays(now, 3);
      const j1 = addDays(now, 1);
      const baseWhere = { tenantId };

      const [deadlinesJ7, deadlinesJ3, deadlinesJ1, deadlinesOverdue, suspendedDeadlines] = await Promise.all([
        tx.legalDeadline.findMany({
          where: { ...baseWhere, alertJ7Sent: false, dueDate: { lte: j7, gt: j3 } },
          include: { Dossier: { select: { id: true, numero: true, typeDossier: true, clientNom: true, responsableId: true } } },
        }),
        tx.legalDeadline.findMany({
          where: { ...baseWhere, alertJ3Sent: false, dueDate: { lte: j3, gt: j1 } },
          include: { Dossier: { select: { id: true, numero: true, typeDossier: true, clientNom: true, responsableId: true } } },
        }),
        tx.legalDeadline.findMany({
          where: { ...baseWhere, alertJ1Sent: false, dueDate: { lte: j1, gte: now } },
          include: { Dossier: { select: { id: true, numero: true, typeDossier: true, clientNom: true, responsableId: true } } },
        }),
        tx.legalDeadline.findMany({
          where: { tenantId, status: { in: ACTIVE_STATUSES }, dueDate: { lt: now } },
        }),
        tx.legalDeadline.findMany({
          where: { tenantId, status: 'SUSPENDED', suspendedAt: { lte: addDays(now, -14) } },
          include: { Dossier: { select: { responsableId: true } } },
        }),
      ]);

      for (const dl of deadlinesJ7) {
        const outcomeJ7 = await sendAlert(tx, dl, 'J-7', 'email', outbox, 'alertJ7Sent');
        await tx.legalDeadline.update({
          where: { id: dl.id },
          data: outcomeJ7 === 'no-mail' ? { alertJ7Sent: true, status: 'APPROACHING' } : { status: 'APPROACHING' },
        });
      }

      for (const dl of deadlinesJ3) {
        const outcomeJ3 = await sendAlert(tx, dl, 'J-3', 'email', outbox, 'alertJ3Sent');
        await notifyInApp(tx, dl, 'J-3');
        await tx.legalDeadline.update({
          where: { id: dl.id },
          data: outcomeJ3 === 'no-mail' ? { alertJ3Sent: true, status: 'URGENT' } : { status: 'URGENT' },
        });
      }

      for (const dl of deadlinesJ1) {
        const outcomeJ1 = await sendAlert(tx, dl, 'J-1', 'email', outbox, 'alertJ1Sent');
        await sendAlert(tx, dl, 'J-1', 'sms');
        await notifyInApp(tx, dl, 'J-1');
        await tx.legalDeadline.update({
          where: { id: dl.id },
          data:
            outcomeJ1 === 'no-mail'
              ? { alertJ1Sent: true, alertSmsSent: true, status: 'CRITICAL' }
              : { alertSmsSent: true, status: 'CRITICAL' },
        });
      }

      for (const dl of deadlinesOverdue) {
        await tx.legalDeadline.update({ where: { id: dl.id }, data: { status: 'OVERDUE' } });
      }
    });

    // Envoi des emails apres la transaction (appels reseau hors transaction)
    for (const mail of outbox) {
      try {
        const result = await sendEmail({ to: mail.to, subject: mail.subject, html: mail.html });
        if (!result.success) {
          // Drapeau non pose : l'alerte sera retentee au prochain passage
          logger.error('Echec envoi email alerte echeance', undefined, { tenantId, error: result.error });
          continue;
        }
        await withTenantContextTransaction(tenantId, async (tx) => {
          await tx.legalDeadline.update({ where: { id: mail.deadlineId }, data: { [mail.flag]: true } });
        });
      } catch (error) {
        logger.error('Erreur envoi email alerte echeance', error instanceof Error ? error : undefined, { tenantId });
      }
    }
  }
}

async function sendAlert(
  tx: any,
  deadline: any,
  alertType: string,
  channel: string,
  outbox?: QueuedEmail[],
  flag?: AlertFlag
): Promise<AlertOutcome> {
  const recent = await tx.deadlineAlert.findFirst({
    where: {
      deadlineId: deadline.id,
      alertType,
      channel,
      sentAt: { gte: new Date(Date.now() - 2 * 3600_000) },
    },
  });
  if (recent) return 'recent';

  const recipient = deadline.Dossier?.responsableId || deadline.createdBy;
  await tx.deadlineAlert.create({
    data: {
      id: randomUUID(),
      deadlineId: deadline.id,
      alertType,
      sentTo: recipient,
      channel,
    },
  });

  if (channel === 'email' && outbox && flag) {
    try {
      const mail = await buildDeadlineEmail(tx, deadline, recipient);
      if (mail) {
        outbox.push({ ...mail, deadlineId: deadline.id, flag });
        return 'queued';
      }
    } catch (error) {
      logger.error('Preparation email alerte echeance impossible', error instanceof Error ? error : undefined, {
        deadlineId: deadline.id,
      });
    }
  }
  return 'no-mail';
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

async function buildDeadlineEmail(tx: any, deadline: any, userId: string | undefined): Promise<PendingEmail | null> {
  if (!userId) {
    logger.error('Alerte echeance sans destinataire', undefined, { deadlineId: deadline.id });
    return null;
  }
  const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user?.email) {
    logger.error('Alerte echeance : email du destinataire introuvable', undefined, { deadlineId: deadline.id });
    return null;
  }
  const dueDate = new Date(deadline.dueDate);
  const joursRestants = Math.max(0, Math.ceil((dueDate.getTime() - Date.now()) / 86_400_000));
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://memolib.space';
  const dossierId = deadline.Dossier?.id || deadline.dossierId || '';
  const template = emailTemplates.deadlineAlert({
    clientName: escapeHtml(deadline.Dossier?.clientNom || '-'),
    dossierNumero: escapeHtml(deadline.Dossier?.numero || '-'),
    dossierType: escapeHtml(deadline.Dossier?.typeDossier || '-'),
    echeance: dueDate,
    joursRestants,
    lienDossier: `${appUrl}/fr/admin/dossiers/${encodeURIComponent(dossierId)}`,
  });
  return { to: user.email, subject: template.subject, html: template.html };
}

async function notifyInApp(tx: any, deadline: any, alertType: string) {
  const userId = deadline.Dossier?.responsableId || deadline.createdBy;
  if (!userId) return;

  const recent = await tx.notification.findFirst({
    where: {
      userId,
      type: `deadline_${alertType.toLowerCase()}`,
      data: { contains: `"deadlineId":"${deadline.id}"` },
      createdAt: { gte: new Date(Date.now() - 4 * 3600_000) },
    },
  });
  if (recent) return;

  const isUrgent = alertType === 'J-1';
  await tx.notification.create({
    data: {
      id: randomUUID(),
      userId,
      type: `deadline_${alertType.toLowerCase()}`,
      title: `${isUrgent ? '🚨' : '⚠️'} Deadline ${alertType} — ${deadline.label}`,
      message: `L'échéance ${deadline.label} arrive à expiration le ${deadline.dueDate.toLocaleDateString('fr-FR')}.`,
      priority: isUrgent ? 'urgent' : 'high',
    },
  });
}