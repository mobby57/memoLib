import { logger } from '@/lib/logger';
import { getSecurePrisma } from '@/lib/prisma';;
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextResponse } from 'next/server';

// Ancien portail client coupe (voir src/proxy.ts, FEATURE_CLIENT_PORTAL_LEGACY) : cette route ne verifie que le
// role CLIENT, sans AccessGrant. Coupee ici car un prefixe dans proxy.ts couperait aussi /documents/upload.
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

export async function GET() {
  const disabled = legacyPortalDisabled();
  if (disabled) return disabled;
  const prisma = await getSecurePrisma();
  try {
    const session = await getServerSessionCompat();
    const user = session?.user;

    if (!user) {
      return NextResponse.json({ error: 'Non authentifiÃ©' }, { status: 401 });
    }

    if (user.role !== 'CLIENT' || !user.tenantId || !user.clientId) {
      return NextResponse.json({ error: 'AccÃ¨s rÃ©servÃ© aux clients' }, { status: 403 });
    }

    const documents = await prisma.document.findMany({
      where: {
        tenantId: user.tenantId,
        OR: [{ clientId: user.clientId }, { Dossier: { clientId: user.clientId } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        Dossier: {
          select: { id: true, numero: true, typeDossier: true },
        },
      },
    });

    return NextResponse.json({ documents });
  } catch (error) {
    logger.error('[CLIENT_VAULT] Listing failed', { error });
    return NextResponse.json(
      { error: 'Erreur lors de la rÃ©cupÃ©ration des documents' },
      { status: 500 }
    );
  }
}

