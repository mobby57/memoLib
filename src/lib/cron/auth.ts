import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { logger } from '@/lib/logger';

/**
 * Authentification unique des routes /api/cron/*.
 *
 * Seul l'en-tête `Authorization: Bearer <CRON_SECRET>` est accepté :
 * - pas d'en-tête `x-vercel-cron` : n'importe quel client peut le forger, et l'application
 *   n'est plus hébergée chez Vercel (Railway) ;
 * - pas de `?token=` : un secret dans l'URL finit dans les journaux de l'hébergeur et des proxys ;
 * - pas de contournement en développement : un NODE_ENV mal positionné ne doit pas ouvrir les crons.
 *
 * La comparaison porte sur des empreintes SHA-256 de même longueur, en temps constant.
 */
export function isAuthorizedCronRequest(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = request.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return false;

  const provided = createHash('sha256').update(header.slice('Bearer '.length)).digest();
  const expected = createHash('sha256').update(secret).digest();
  return timingSafeEqual(provided, expected);
}

/**
 * Renvoie la réponse d'erreur à retourner si la requête n'est pas autorisée, sinon null.
 * Toujours 401, y compris si CRON_SECRET n'est pas configuré (échec fermé) : une réponse
 * distincte indiquerait à un appelant non authentifié l'état de la configuration.
 * L'absence de secret est signalée dans le journal du serveur.
 */
export function cronAuthError(request: Request): NextResponse | null {
  if (!process.env.CRON_SECRET) {
    logger.warn('cron: CRON_SECRET non configuré, requête refusée', { path: new URL(request.url).pathname });
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  }
  if (!isAuthorizedCronRequest(request)) {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  }
  return null;
}
