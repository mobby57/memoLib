import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { approveOutboundEmail } from '@/lib/email/outbound-approval';

/** POST /api/outbound-emails/[id]/approve : un avocat approuve, l'email part. */
export async function POST(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
  const tenantId = session.user.tenantId as string | null;
  if (!tenantId) return NextResponse.json({ error: 'Cabinet requis' }, { status: 403 });
  if (session.user.role === 'CLIENT') return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });

  const { id } = await params;
  const outcome = await approveOutboundEmail(id, tenantId, session.user.id as string);

  if (outcome.ok) return NextResponse.json({ success: true, status: outcome.status });
  if (outcome.reason === 'NOT_FOUND') {
    return NextResponse.json({ error: 'Email introuvable ou deja traite' }, { status: 404 });
  }
  if (outcome.reason === 'EXPIRED') {
    return NextResponse.json({ error: 'Email expire, il ne sera pas envoye' }, { status: 410 });
  }
  return NextResponse.json({ error: 'Envoi impossible', detail: outcome.detail }, { status: 502 });
}
