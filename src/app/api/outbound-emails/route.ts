import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';

const ALLOWED_STATUS = new Set(['PENDING', 'SENT', 'FAILED', 'REJECTED', 'EXPIRED']);

/** GET /api/outbound-emails?status=PENDING : emails clients en attente d'approbation (cabinet de la session). */
export async function GET(request: NextRequest) {
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
  const tenantId = session.user.tenantId as string | null;
  if (!tenantId) return NextResponse.json({ error: 'Cabinet requis' }, { status: 403 });
  if (session.user.role === 'CLIENT') return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });

  const status = new URL(request.url).searchParams.get('status') || 'PENDING';
  if (!ALLOWED_STATUS.has(status)) {
    return NextResponse.json({ error: 'status invalide' }, { status: 400 });
  }

  const items = await prisma.outboundEmailApproval.findMany({
    where: { tenantId, status },
    orderBy: { requestedAt: 'desc' },
    take: 200,
    select: {
      id: true, source: true, dossierId: true, toEmail: true, subject: true, html: true,
      status: true, requestedAt: true, expiresAt: true, decidedBy: true, decidedAt: true,
      rejectionReason: true, sentAt: true, sendError: true,
    },
  });

  return NextResponse.json({ success: true, items, count: items.length });
}
