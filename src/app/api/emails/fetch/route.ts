import { NextResponse } from 'next/server';

/**
 * /api/emails/fetch : DÉSACTIVÉ.
 *
 * Cette route lisait une boîte Gmail unique (GMAIL_IMAP_USER / GMAIL_IMAP_PASSWORD)
 * et injectait les messages dans le tenant de l'utilisateur connecté, quel qu'il soit.
 * Elle est coupée pour empêcher l'import de cette boîte partagée dans un autre cabinet.
 *
 * La connexion des boîtes mail passe par les flux OAuth /api/email/connect/*.
 */
function gone() {
  return NextResponse.json(
    { error: 'gone', message: 'Cette route est désactivée.' },
    { status: 410 }
  );
}

export const dynamic = 'force-dynamic';

export async function POST() {
  return gone();
}

export async function GET() {
  return gone();
}
