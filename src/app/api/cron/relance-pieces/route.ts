import { NextRequest, NextResponse } from 'next/server';
import { getSystemPrisma } from '@/lib/prisma';
import { queueClientEmail } from '@/lib/email/outbound-approval';
import { logger } from '@/lib/logger';

/** Identifiant de semaine ISO (AAAA-Snn) : une relance en attente par dossier et par semaine. */
function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-S${String(week).padStart(2, '0')}`;
}

/**
 * GET /api/cron/relance-pieces
 * Cron quotidien : prepare une relance pour les clients dont des pieces sont manquantes depuis +7 jours.
 * Les relances ne partent PAS : elles attendent l'approbation d'un avocat (/api/outbound-emails).
 * Appele par Vercel Cron ou manuellement.
 */
export async function GET(req: NextRequest) {
  // Echec ferme : sans CRON_SECRET configure, l'endpoint reste ferme (il envoie de vrais emails).
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || req.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Cron : aucune session utilisateur, donc client systeme (getSecurePrisma exige un cabinet en session).
  const prisma = getSystemPrisma();
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  // Trouver les dossiers avec pieces manquantes depuis +7j
  const dossiers = await prisma.dossier.findMany({
    where: {
      checklistComplete: false,
      checklistTotal: { gt: 0 },
      createdAt: { lt: sevenDaysAgo },
      statut: { in: ['en_cours', 'nouveau'] },
    },
    include: {
      client: true,
      checklistItems: { where: { status: 'missing', required: true } },
    },
  });

  let relancesSent = 0;

  for (const dossier of dossiers) {
    if (!dossier.client?.email || dossier.checklistItems.length === 0) continue;

    const missingPieces = dossier.checklistItems.map(i => `- ${i.label}`).join('\n');

    const sent = await queueClientEmail({
      tenantId: dossier.tenantId,
      dossierId: dossier.id,
      source: 'cron/relance-pieces',
      dedupeKey: `relance-pieces:${dossier.id}:${isoWeek(new Date())}`,
      to: dossier.client.email,
      subject: `Pieces manquantes - dossier ${dossier.numero}`,
      html: `<p>Bonjour,</p><p>Il manque les pieces suivantes pour votre dossier :</p><pre>${missingPieces}</pre><p>Merci de les transmettre a votre cabinet.</p>`,
      text: `Bonjour,\n\nIl manque les pieces suivantes pour votre dossier :\n${missingPieces}\n\nMerci de les transmettre a votre cabinet.`,
    });
    if (sent.queued) {
      relancesSent++;
    } else if (!sent.duplicate) {
      logger.error('Echec relance pieces', undefined, {
        tenantId: dossier.tenantId,
        dossierId: dossier.id,
      });
    }
  }

  return NextResponse.json({
    success: true,
    relancesSent,
    dossiersChecked: dossiers.length,
    message: `${relancesSent} relance(s) mise(s) en attente d'approbation (aucun email envoye)`,
  });
}

