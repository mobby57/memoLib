import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextRequest, NextResponse } from 'next/server';
import { getSecurePrisma } from '@/lib/prisma';;
import { logger } from '@/lib/logger';
import { createOAuthState } from '@/lib/security/oauth-state';

/**
 * GET /api/email/connect/gmail
 * 
 * Redirige vers Google OAuth pour autoriser l'accÃ¨s Gmail (lecture emails).
 * Flow sÃ©parÃ© de l'auth NextAuth â€” sert uniquement Ã  connecter la boÃ®te mail.
 */
export async function GET(request: NextRequest) {
  const prisma = await getSecurePrisma();
  const session = await getServerSessionCompat();
  const baseUrl = process.env.NEXTAUTH_URL || 'https://memolib.space';
  
  if (!session?.user?.tenantId) {
    return NextResponse.redirect(`${baseUrl}/fr/auth/login`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return NextResponse.json(
      { error: 'Google OAuth non configurÃ© (GOOGLE_CLIENT_ID manquant)' },
      { status: 503 }
    );
  }

  const redirectUri = `${baseUrl}/api/email/connect/gmail/callback`;

  // Scopes Gmail en lecture seule
  const scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/userinfo.email',
  ].join(' ');

  // State signe : tenantId + userId + provider + expiration (10 min)
  const state = createOAuthState({
    tenantId: session.user.tenantId,
    userId: session.user.id as string,
    provider: 'gmail',
  });
  if (!state) {
    return NextResponse.json(
      { error: 'OAUTH_STATE_SECRET manquant : connexion Gmail indisponible' },
      { status: 503 }
    );
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: scopes,
    access_type: 'offline', // Pour obtenir un refresh_token
    prompt: 'consent',      // Forcer le consentement pour le refresh_token
    state,
  });

  const googleAuthUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;

  return NextResponse.redirect(googleAuthUrl);
}

