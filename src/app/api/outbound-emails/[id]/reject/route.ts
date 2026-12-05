import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { rejectOutboundEmail } from '@/lib/email/outbound-approval';

/** POST /api/outbound-emails/[id]/reject : un avocat refuse, l'email ne part jamais. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSessionCompat();
  if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
  const tenantId = session.user.tenantId as string | null;
  if (!tenantId) return NextResponse.json({ error: 'Cabinet requis' }, { status: 403 });
  if (session.user.role === 'CLIENT') return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });

  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const ok = await rejectOutboundEmail(id, tenantId, session.user.id as string, body?.reason);
  if (!ok) return NextResponse.json({ error: 'Email introuvable ou deja traite' }, { status: 404 });
  return NextResponse.json({ success: true, status: 'REJECTED' });
}
