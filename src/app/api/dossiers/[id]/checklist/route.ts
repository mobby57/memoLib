import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextRequest, NextResponse } from 'next/server';
import { getSecurePrisma } from '@/lib/prisma';;
import { getChecklistForType, generateDossierInboxEmail } from '@/lib/dossier/checklist-templates';

/**
 * Les écritures sur la checklist (création, changement de statut d'une pièce) sont réservées au personnel
 * du cabinet. Un compte client (clientId renseigné ou rôle CLIENT) ne doit pas pouvoir valider ses propres pièces.
 */
function isClientUser(user: { clientId?: unknown; role?: unknown }): boolean {
  return Boolean(user.clientId) || String(user.role ?? '').toUpperCase() === 'CLIENT';
}

function forbiddenForClient() {
  return NextResponse.json({ error: 'Acces interdit : reserve au personnel du cabinet' }, { status: 403 });
}

/**
 * GET /api/dossiers/[id]/checklist
 * Retourne la checklist du dossier avec statut de chaque piece
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const prisma = await getSecurePrisma();
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });

  const { id } = await params;
  const user = session.user as any;

  const dossier = await prisma.dossier.findFirst({
    where: { id, tenantId: user.tenantId },
    select: {
      id: true, numero: true, typeDossier: true, inboxEmail: true,
      checklistComplete: true, checklistTotal: true, checklistReceived: true,
      checklistItems: { orderBy: { order: 'asc' } },
    },
  });

  if (!dossier) return NextResponse.json({ error: 'Dossier non trouve' }, { status: 404 });

  return NextResponse.json({
    dossierId: dossier.id,
    numero: dossier.numero,
    inboxEmail: dossier.inboxEmail,
    complete: dossier.checklistComplete,
    progress: { total: dossier.checklistTotal, received: dossier.checklistReceived },
    items: dossier.checklistItems,
  });
}

/**
 * POST /api/dossiers/[id]/checklist
 * Initialise la checklist depuis le template (appele a la creation du dossier)
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const prisma = await getSecurePrisma();
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });

  const { id } = await params;
  const user = session.user as any;
  if (isClientUser(user)) return forbiddenForClient();

  const dossier = await prisma.dossier.findFirst({
    where: { id, tenantId: user.tenantId },
  });

  if (!dossier) return NextResponse.json({ error: 'Dossier non trouve' }, { status: 404 });

  // Generate inbox email
  const inboxEmail = generateDossierInboxEmail(dossier.numero);

  // Get checklist template
  const template = getChecklistForType(dossier.typeDossier);

  // Create checklist items
  const items = await Promise.all(
    template.map((item, index) =>
      prisma.dossierChecklistItem.create({
        data: {
          dossierId: id,
          tenantId: user.tenantId,
          label: item.label,
          category: item.category,
          required: item.required,
          order: index,
        },
      })
    )
  );

  // Update dossier
  await prisma.dossier.update({
    where: { id },
    data: {
      inboxEmail,
      checklistTotal: template.length,
      checklistReceived: 0,
      checklistComplete: false,
    },
  });

  return NextResponse.json({
    success: true,
    inboxEmail,
    items: items.length,
    message: `Checklist initialisee (${items.length} pieces) â€” email: ${inboxEmail}`,
  }, { status: 201 });
}

/**
 * PATCH /api/dossiers/[id]/checklist
 * Met a jour le statut d'un item (piece recue/validee)
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const prisma = await getSecurePrisma();
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });

  const { id } = await params;
  const user = session.user as any;
  if (isClientUser(user)) return forbiddenForClient();
  const { itemId, status, notes } = await req.json();

  if (!itemId || !['missing', 'received', 'validated', 'rejected'].includes(status)) {
    return NextResponse.json({ error: 'itemId et status requis (missing/received/validated/rejected)' }, { status: 400 });
  }

  const item = await prisma.dossierChecklistItem.findFirst({
    where: { id: itemId, dossierId: id, tenantId: user.tenantId },
  });

  if (!item) return NextResponse.json({ error: 'Item non trouve' }, { status: 404 });

  await prisma.dossierChecklistItem.update({
    where: { id: itemId },
    data: {
      status,
      receivedAt: status === 'received' ? new Date() : item.receivedAt,
      notes: notes || item.notes,
    },
  });

  // Recalculate progress
  const allItems = await prisma.dossierChecklistItem.findMany({ where: { dossierId: id } });
  const received = allItems.filter(i => i.status === 'received' || i.status === 'validated').length;
  const requiredItems = allItems.filter(i => i.required);
  const requiredReceived = requiredItems.filter(i => i.status === 'received' || i.status === 'validated').length;
  const complete = requiredReceived === requiredItems.length;

  await prisma.dossier.update({
    where: { id },
    data: { checklistReceived: received, checklistComplete: complete },
  });

  return NextResponse.json({
    success: true,
    progress: { total: allItems.length, received, complete },
    message: complete ? 'DOSSIER COMPLET â€” Action requise' : `${received}/${allItems.length} pieces recues`,
  });
}

