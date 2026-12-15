import { NextRequest, NextResponse } from 'next/server';
import { getSystemPrisma } from '@/lib/prisma';
import { queueClientEmail } from '@/lib/email/outbound-approval';
import { cronAuthError } from '@/lib/cron/auth';
import { logger } from '@/lib/logger';

/**
 * GET /api/cron/rappel-audiences
 * Cron quotidien : envoie un rappel J-1 pour les audiences du lendemain.
 * Inclut un resume du dossier.
 */
export async function GET(request: NextRequest) {
  const denied = cronAuthError(request);
  if (denied) return denied;

  // Cron : aucune session utilisateur, donc client systeme (getSecurePrisma exige un cabinet en session).
  const prisma = getSystemPrisma();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);

  const dayAfter = new Date(tomorrow);
  dayAfter.setDate(dayAfter.getDate() + 1);

  const audiences = await prisma.calendarEvent.findMany({
    where: {
      startDate: { gte: tomorrow, lt: dayAfter },
      type: { in: ['audience', 'AUDIENCE', 'rdv_tribunal'] },
    },
    include: {
      dossier: {
        select: { numero: true, typeDossier: true, objet: true, juridiction: true, Client: { select: { email: true } } },
      },
    },
  });

  let rappelsEnvoyes = 0;
  for (const audience of audiences) {
    const clientEmail = audience.dossier?.Client?.email;
    if (!clientEmail) continue;
    const sent = await queueClientEmail({
      tenantId: audience.tenantId,
      dossierId: audience.dossierId ?? null,
      source: 'cron/rappel-audiences',
      dedupeKey: `audience:${audience.id}`,
      expiresAt: audience.startDate,
      to: clientEmail,
      subject: 'Rappel - audience demain',
      html: '<p>Votre audience est prevue demain. Merci de consulter les informations de votre dossier.</p>',
      text: 'Votre audience est prevue demain. Merci de consulter les informations de votre dossier.',
    });
    if (sent.queued) rappelsEnvoyes++;
  }
  logger.info('Rappels audiences traites', {
    audienceCount: audiences.length,
    sentCount: rappelsEnvoyes,
  });

  return NextResponse.json({
    success: true,
    audiencesDemain: audiences.length,
    rappelsEnvoyes,
  });
}

