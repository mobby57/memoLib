import { calendarService } from '@/lib/calendar/calendar-service';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * GET /api/calendar/ics
 * Genere le flux ICS (iCal) du cabinet de l'utilisateur connecte.
 * Le cabinet vient de la session : un parametre `tenantId` dans l'URL est ignore.
 */
export async function GET() {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
  }
  const tenantId = session.user.tenantId as string | null;
  if (!tenantId) {
    return NextResponse.json({ error: 'Cabinet requis' }, { status: 403 });
  }
  if (session.user.role === 'CLIENT') {
    return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });
  }

  const ics = calendarService.generateICS(tenantId);

  return new NextResponse(ics, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="memoLib-calendrier.ics"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
