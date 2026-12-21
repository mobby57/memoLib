/**
 * API Messages Multi-Canal
 * Récupération et gestion des messages de tous les canaux
 */

import { logger } from '@/lib/logger';
import { auditService } from '@/lib/multichannel/audit-service';
import { multiChannelService } from '@/lib/multichannel/channel-service';
import { ChannelType } from '@/lib/multichannel/types';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenantContext } from '@/lib/prisma';
import { sendEmail } from '@/lib/email/email-service';
import { escapeHtml } from '@/lib/security';

/**
 * GET /api/multichannel/messages
 * Récupérer les messages avec filtrage
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSessionCompat();
    if (!session?.user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const user = session.user as any;
    const tenantId = user.tenantId;

    if (!tenantId && user.role !== 'SUPER_ADMIN') {
      return NextResponse.json({ error: 'Tenant non trouvé' }, { status: 403 });
    }

    const url = new URL(request.url);
    const options = {
      channel: url.searchParams.get('channel') as ChannelType | undefined,
      status: url.searchParams.get('status') || undefined,
      clientId: url.searchParams.get('clientId') || undefined,
      dossierId: url.searchParams.get('dossierId') || undefined,
      startDate: url.searchParams.get('startDate')
        ? new Date(url.searchParams.get('startDate')!)
        : undefined,
      endDate: url.searchParams.get('endDate')
        ? new Date(url.searchParams.get('endDate')!)
        : undefined,
      page: parseInt(url.searchParams.get('page') || '1'),
      limit: parseInt(url.searchParams.get('limit') || '50'),
    };

    const result = await multiChannelService.getMessages(tenantId, options);

    return NextResponse.json({
      success: true,
      ...result,
      page: options.page,
      limit: options.limit,
      totalPages: Math.ceil(result.total / options.limit),
    });
  } catch (error) {
    logger.error('Erreur récupération messages', error instanceof Error ? error : undefined, {
      route: '/api/multichannel/messages',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/**
 * POST /api/multichannel/messages
 * Envoyer un message sortant (email uniquement) a un client du cabinet.
 *
 * Garde-fous :
 * - session + tenantId obligatoires
 * - destinataire valide ET rattache a un Client du meme tenant
 * - contenu echappe avant insertion dans le HTML
 * - envoi via email-service (pas d'appel direct au transporteur)
 * - aucune reponse "simulation" : un echec d'envoi est un echec
 */
const sendMessageSchema = z.object({
  channel: z.string().trim().min(1).max(30),
  recipient: z.string().trim().toLowerCase().email().max(254),
  subject: z
    .string()
    .max(300)
    .refine((v) => !/[\r\n]/.test(v), 'Objet invalide')
    .transform((v) => v.trim())
    .optional(),
  message: z.string().min(1).max(20000),
  dossierId: z.string().trim().max(100).optional(),
});

const NOT_CONFIGURED_MARKER = 'transporteur';

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSessionCompat();
    if (!session?.user) {
      return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
    }

    const user = session.user as any;
    const tenantId: string | undefined = user.tenantId;
    if (!tenantId) {
      return NextResponse.json({ error: 'Tenant non trouvé' }, { status: 403 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
    }

    const parsed = sendMessageSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Données invalides' },
        { status: 400 }
      );
    }
    const { channel, recipient, subject, message: messageBody, dossierId } = parsed.data;

    if (channel !== 'email') {
      return NextResponse.json({ error: 'Canal non pris en charge' }, { status: 501 });
    }

    // Le destinataire doit etre un client du cabinet de l'utilisateur.
    // La recherche insensible a la casse peut interpreter % et _ comme jokers : on
    // reverifie donc l'egalite exacte (normalisee) cote application.
    const candidates = await withTenantContext<Array<{ id: string; email: string }>>(tenantId, (db) =>
      db.client.findMany({
        where: { tenantId, email: { equals: recipient, mode: 'insensitive' } },
        select: { id: true, email: true },
        take: 50,
      })
    );
    const client = candidates.find((c) => c.email.trim().toLowerCase() === recipient);
    if (!client) {
      return NextResponse.json({ error: 'Destinataire non autorisé' }, { status: 403 });
    }

    const authorName = escapeHtml(String(user.name || 'votre cabinet'));
    const html =
      `<div style="font-family: sans-serif;">${escapeHtml(messageBody).replace(/\r?\n/g, '<br>')}</div>` +
      `<hr style="border: none; border-top: 1px solid #eee; margin-top: 20px;">` +
      `<p style="font-size: 12px; color: #999;">Envoyé via MemoLib par ${authorName}</p>`;

    const sendResult = await sendEmail({
      to: recipient,
      subject: subject || 'Message de MemoLib',
      html,
      text: `${messageBody}\n\n--\nEnvoyé via MemoLib par ${String(user.name || 'votre cabinet')}`,
      replyTo: typeof user.email === 'string' ? user.email : undefined,
    });

    if (!sendResult.success) {
      const notConfigured = (sendResult.error || '').toLowerCase().includes(NOT_CONFIGURED_MARKER);
      logger.warn('Envoi message multicanal échoué', { route: '/api/multichannel/messages' });
      return NextResponse.json(
        {
          error: notConfigured
            ? 'Service email non configuré'
            : "Le message n'a pas pu être envoyé",
        },
        { status: notConfigured ? 503 : 502 }
      );
    }

    // Journal d'audit apres envoi reussi ; son echec ne doit pas masquer l'envoi.
    try {
      await auditService.log({
        action: 'MESSAGE_SENT',
        channel: 'EMAIL',
        actorType: 'USER',
        actorId: user.id,
        actorName: user.name,
        resourceType: 'MESSAGE',
        resourceId: 'new',
        tenantId,
        clientId: client.id,
        details: { recipient, subject, dossierId },
      });
    } catch (auditError) {
      logger.warn('Audit message multicanal non enregistré', {
        route: '/api/multichannel/messages',
        error: auditError instanceof Error ? auditError.message : 'inconnue',
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Message envoyé via email',
      channel: 'email',
    });
  } catch (error) {
    logger.error('Erreur envoi message', error instanceof Error ? error : undefined, {
      route: '/api/multichannel/messages',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}
