// @ts-nocheck
import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import prisma from '@/lib/prisma';
import { NotificationService } from '@/lib/notifications';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';

/** Resout le cabinet depuis la session, jamais depuis la requete. */
async function requireTenantSession() {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return { error: NextResponse.json({ error: 'Non authentifie' }, { status: 401 }) };
  }
  if (!session.user.tenantId) {
    return { error: NextResponse.json({ error: 'Cabinet requis' }, { status: 403 }) };
  }
  if (session.user.role === 'CLIENT') {
    return { error: NextResponse.json({ error: 'Acces refuse' }, { status: 403 }) };
  }
  return { user: session.user, tenantId: session.user.tenantId as string };
}

const PATCHABLE_FIELDS = [
  'title', 'description', 'location', 'startDate', 'endDate', 'allDay',
  'type', 'status', 'reminders', 'isRecurring', 'recurrenceRule',
] as const;

// GET - Recuperer les evenements du calendrier
export async function GET(request: NextRequest) {
  try {
    const ctx = await requireTenantSession();
    if ('error' in ctx) return ctx.error;
    const tenantId = ctx.tenantId;
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const dossierId = searchParams.get('dossierId');
    const clientId = searchParams.get('clientId');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');
    const type = searchParams.get('type');

    const where: Record<string, unknown> = { tenantId };

    if (userId) where.userId = userId;
    if (dossierId) where.dossierId = dossierId;
    if (clientId) where.clientId = clientId;
    if (type) where.type = type;

    if (startDate || endDate) {
      where.startDate = {};
      if (startDate) (where.startDate as Record<string, Date>).gte = new Date(startDate);
      if (endDate) (where.startDate as Record<string, Date>).lte = new Date(endDate);
    }

    const events = await prisma.calendarEvent.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        dossier: { select: { numero: true, typeDossier: true } },
        client: { select: { firstName: true, lastName: true } },
      },
      orderBy: { startDate: 'asc' },
    });

    return NextResponse.json({ events });
  } catch (error) {
    logger.error('Erreur GET calendar:', { error });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// POST - Creer un evenement
export async function POST(request: NextRequest) {
  try {
    const ctx = await requireTenantSession();
    if ('error' in ctx) return ctx.error;
    const tenantId = ctx.tenantId;
    const body = await request.json();
    const {
      userId: requestedUserId,
      dossierId,
      clientId,
      title,
      description,
      location,
      startDate,
      endDate,
      allDay = false,
      type = 'rdv',
      status = 'confirmed',
      reminders,
      isRecurring = false,
      recurrenceRule,
    } = body;

    if (!title || !startDate || !endDate) {
      return NextResponse.json(
        { error: 'title, startDate et endDate requis' },
        { status: 400 }
      );
    }

    const userId = requestedUserId || ctx.user.id;
    if (userId !== ctx.user.id) {
      const member = await prisma.user.findFirst({ where: { id: userId, tenantId }, select: { id: true } });
      if (!member) return NextResponse.json({ error: 'Utilisateur introuvable' }, { status: 404 });
    }
    if (dossierId) {
      const d = await prisma.dossier.findFirst({ where: { id: dossierId, tenantId }, select: { id: true } });
      if (!d) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 });
    }
    if (clientId) {
      const cl = await prisma.client.findFirst({ where: { id: clientId, tenantId }, select: { id: true } });
      if (!cl) return NextResponse.json({ error: 'Client introuvable' }, { status: 404 });
    }
    const event = await prisma.calendarEvent.create({
      data: {
        tenantId,
        userId,
        dossierId,
        clientId,
        title,
        description,
        location,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        allDay,
        type,
        status,
        reminders: reminders ? JSON.stringify(reminders) : null,
        isRecurring,
        recurrenceRule,
      },
      include: {
        user: { select: { name: true, email: true } },
        dossier: { select: { numero: true } },
        client: { select: { firstName: true, lastName: true } },
      },
    });

    // Planifier les rappels si demande
    if (reminders && Array.isArray(reminders)) {
      await scheduleReminders(event.id, userId, title, new Date(startDate), reminders);
    }

    return NextResponse.json({ success: true, event });
  } catch (error) {
    logger.error('Erreur POST calendar:', { error });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// PATCH - Mettre a jour un evenement
export async function PATCH(request: NextRequest) {
  try {
    const ctx = await requireTenantSession();
    if ('error' in ctx) return ctx.error;
    const body = await request.json();
    const { eventId } = body;

    if (!eventId) {
      return NextResponse.json({ error: 'eventId requis' }, { status: 400 });
    }

    const existing = await prisma.calendarEvent.findFirst({
      where: { id: eventId, tenantId: ctx.tenantId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Evenement introuvable' }, { status: 404 });
    }

    const updateData: Record<string, unknown> = {};
    for (const key of PATCHABLE_FIELDS) {
      if (body[key] !== undefined) updateData[key] = body[key];
    }
    // Convertir les dates si presentes
    if (updateData.startDate) updateData.startDate = new Date(updateData.startDate);
    if (updateData.endDate) updateData.endDate = new Date(updateData.endDate);
    if (updateData.reminders) updateData.reminders = JSON.stringify(updateData.reminders);

    const event = await prisma.calendarEvent.update({
      where: { id: eventId },
      data: updateData as any,
      include: {
        user: { select: { name: true, email: true } },
        dossier: { select: { numero: true } },
        client: { select: { firstName: true, lastName: true } },
      },
    });

    return NextResponse.json({ success: true, event });
  } catch (error) {
    logger.error('Erreur PATCH calendar:', { error });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// DELETE - Supprimer un evenement
export async function DELETE(request: NextRequest) {
  try {
    const ctx = await requireTenantSession();
    if ('error' in ctx) return ctx.error;
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('eventId');

    if (!eventId) {
      return NextResponse.json({ error: 'eventId requis' }, { status: 400 });
    }

    const result = await prisma.calendarEvent.deleteMany({
      where: { id: eventId, tenantId: ctx.tenantId },
    });
    if (result.count === 0) {
      return NextResponse.json({ error: 'Evenement introuvable' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('Erreur DELETE calendar:', { error });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// Planifier des rappels pour un evenement
async function scheduleReminders(
  eventId: string,
  userId: string,
  title: string,
  eventDate: Date,
  reminders: Array<{ minutes: number; type: string }>
) {
  for (const reminder of reminders) {
    const reminderDate = new Date(eventDate.getTime() - reminder.minutes * 60 * 1000);
    
    // Si le rappel est dans le futur, le planifier
    if (reminderDate > new Date()) {
      const delay = reminderDate.getTime() - Date.now();
      
      // Pour les rappels a court terme, utiliser setTimeout
      // Pour les rappels a long terme, utiliser une tache planifiee (cron)
      if (delay < 24 * 60 * 60 * 1000) { // Moins de 24h
        setTimeout(async () => {
          try {
            await NotificationService.deadlineApproaching(userId, {
              title,
              date: eventDate,
              type: 'calendar',
              id: eventId,
            });
          } catch (error) {
            logger.error('Erreur envoi rappel:', { error });
          }
        }, delay);
      }
    }
  }
}

