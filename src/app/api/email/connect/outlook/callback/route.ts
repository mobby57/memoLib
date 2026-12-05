import { NextRequest, NextResponse } from 'next/server';
import { getSecurePrisma } from '@/lib/prisma';;
import { logger } from '@/lib/logger';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { verifyOAuthState } from '@/lib/security/oauth-state';

/**
 * GET /api/email/connect/outlook/callback
 * 
 * ReÃ§oit le code OAuth de Microsoft aprÃ¨s consentement.
 * Ã‰change le code contre des tokens, stocke en base.
 */
export async function GET(request: NextRequest) {
  const prisma = await getSecurePrisma();
  const baseUrl = process.env.NEXTAUTH_URL || 'https://memolib.space';
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const error = searchParams.get('error');

  if (error) {
    logger.warn('[Outlook Connect] Consentement refusÃ©', { error });
    return NextResponse.redirect(`${baseUrl}/fr/settings/emails?error=consent_denied`);
  }

  if (!code || !state) {
    return NextResponse.redirect(`${baseUrl}/fr/settings/emails?error=invalid_callback`);
  }

  // DÃ©coder le state
  // Le state doit etre signe, recent, et correspondre a la session qui revient du fournisseur.
  const session = await getServerSessionCompat();
  if (!session?.user?.tenantId) {
    return NextResponse.redirect(`${baseUrl}/fr/auth/login`);
  }
  const verified = verifyOAuthState(state, {
    provider: 'outlook',
    tenantId: session.user.tenantId as string,
    userId: session.user.id as string,
  });
  if (!verified) {
    logger.warn('[Outlook Connect] State OAuth invalide ou ne correspondant pas a la session');
    return NextResponse.redirect(`${baseUrl}/fr/settings/emails?error=invalid_state`);
  }
  const { tenantId, userId } = verified;

  const clientId = process.env.AZURE_CLIENT_ID!;
  const clientSecret = process.env.AZURE_CLIENT_SECRET!;
  const azureTenantId = process.env.AZURE_TENANT_ID || 'common';
  const redirectUri = `${baseUrl}/api/email/connect/outlook/callback`;

  try {
    // Ã‰changer le code contre des tokens
    const tokenRes = await fetch(`https://login.microsoftonline.com/${azureTenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        scope: 'https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read offline_access',
      }).toString(),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      logger.error('[Outlook Connect] Token exchange failed', { error: err });
      return NextResponse.redirect(`${baseUrl}/fr/settings/emails?error=token_exchange_failed`);
    }

    const tokens = await tokenRes.json();

    // RÃ©cupÃ©rer l'email Microsoft
    const profileRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = await profileRes.json();
    const outlookEmail = profile.mail || profile.userPrincipalName;

    // Stocker la connexion en base
    await prisma.emailAccount.upsert({
      where: {
        tenantId_email: {
          tenantId,
          email: outlookEmail,
        },
      },
      update: {
        provider: 'outlook',
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || undefined,
        tokenExpiry: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000)
          : undefined,
        isActive: true,
        updatedAt: new Date(),
      },
      create: {
        id: crypto.randomUUID(),
        tenantId,
        userId,
        email: outlookEmail,
        provider: 'outlook',
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || null,
        tokenExpiry: tokens.expires_in
          ? new Date(Date.now() + tokens.expires_in * 1000)
          : null,
        isActive: true,
        updatedAt: new Date(),
      },
    });

    logger.info(`[Outlook Connect] BoÃ®te connectÃ©e: ${outlookEmail} pour tenant ${tenantId}`);

    return NextResponse.redirect(
      `${baseUrl}/fr/settings/emails?success=outlook_connected&email=${encodeURIComponent(outlookEmail)}`
    );
  } catch (error) {
    logger.error('[Outlook Connect] Erreur callback', error);
    return NextResponse.redirect(`${baseUrl}/fr/settings/emails?error=server_error`);
  }
}

