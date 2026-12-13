import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextRequest, NextResponse } from 'next/server';
import { getSecurePrisma } from '@/lib/prisma';;

/**
 * POST /api/client/dossiers/[id]/upload
 * Permet au client d'uploader une piece directement.
 * Met a jour la checklist automatiquement.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const prisma = await getSecurePrisma();
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });

  const { id } = await params;
  const user = session.user as any;

  // Route reservee aux comptes clients : sans clientId, la condition de propriete ci-dessous serait ignoree par Prisma.
  if (!user.clientId) {
    return NextResponse.json({ error: 'Acces interdit : reserve aux clients' }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get('file') as File;
  const checklistItemId = formData.get('checklistItemId') as string;

  if (!file) {
    return NextResponse.json({ error: 'Fichier requis' }, { status: 400 });
  }

  // Verifier que le dossier appartient au client
  const dossier = await prisma.dossier.findFirst({
    where: { id, clientId: user.clientId },
  });

  if (!dossier) {
    return NextResponse.json({ error: 'Dossier non trouve' }, { status: 404 });
  }

  // Si un item de checklist est specifie, le marquer comme recu
  if (checklistItemId) {
    // L'item doit appartenir au dossier verifie ci-dessus (et a son cabinet).
    const updated = await prisma.dossierChecklistItem.updateMany({
      where: { id: checklistItemId, dossierId: id, tenantId: dossier.tenantId },
      data: {
        status: 'received',
        receivedAt: new Date(),
        receivedVia: 'upload_client',
        notes: `Fichier: ${file.name} (${(file.size / 1024).toFixed(0)} KB)`,
      },
    });

    if (updated.count === 0) {
      return NextResponse.json({ error: 'Piece introuvable pour ce dossier' }, { status: 404 });
    }

    // Recalculer progression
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
      fileName: file.name,
      checklistItem: checklistItemId,
      progress: `${received}/${allItems.length}`,
      complete,
      message: complete ? 'Dossier COMPLET ! Votre avocat va le traiter.' : `Piece recue (${received}/${allItems.length})`,
    });
  }

  return NextResponse.json({
    success: true,
    fileName: file.name,
    size: `${(file.size / 1024).toFixed(0)} KB`,
    message: 'Document uploade avec succes',
  });
}

