import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { logger } from '@/lib/logger';
import { getSecurePrisma } from '@/lib/prisma';;
import { readFile } from 'fs/promises';

// Ancien portail client coupe (voir src/proxy.ts, FEATURE_CLIENT_PORTAL_LEGACY) : cette route ne verifie que le
// role CLIENT, sans AccessGrant, et lit un chemin disque sans controle antivirus.
function legacyPortalDisabled() {
  const flag = process.env.FEATURE_CLIENT_PORTAL_LEGACY;
  if (flag === 'true' || flag === '1') return null;
  return NextResponse.json(
    {
      error: 'Feature not available',
      code: 'FEATURE_DISABLED',
      module: 'client-portal-legacy',
    },
    { status: 404 }
  );
}

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const disabled = legacyPortalDisabled();
  if (disabled) return disabled;
  const prisma = await getSecurePrisma();
  try {
    const session = await getServerSessionCompat();
    
    if (!session?.user) {
      return NextResponse.json({ error: 'Non autorise' }, { status: 401 });
    }

    const userId = (session.user as any).id;
    const userRole = (session.user as any).role;

    if (userRole !== 'CLIENT') {
      return NextResponse.json({ error: 'Acces reserve aux clients' }, { status: 403 });
    }

    const documentId = params.id;

    // Verifier que le document appartient au client
    const document = await prisma.document.findFirst({
      where: {
        id: documentId,
        OR: [
          { uploadedBy: userId },
          {
            dossier: {
              clientId: userId,
            },
          },
        ],
      },
    });

    if (!document) {
      return NextResponse.json(
        { error: 'Document non trouve ou acces refuse' },
        { status: 404 }
      );
    }

    // Lire le fichier
    const fileBuffer = await readFile(document.path);

    logger.info(`Client ${userId} a telecharge le document ${document.originalName}`);

    // Retourner le fichier
    return new NextResponse(fileBuffer, {
      headers: {
        'Content-Type': document.mimeType,
        'Content-Disposition': `attachment; filename="${encodeURIComponent(document.originalName)}"`,
        'Content-Length': document.size.toString(),
      },
    });
  } catch (error) {
    logger.error('Erreur telechargement document client', { error });
    return NextResponse.json(
      { error: 'Erreur serveur lors du telechargement' },
      { status: 500 }
    );
  }
}

