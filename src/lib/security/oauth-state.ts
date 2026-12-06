/**
 * Parametre `state` OAuth signe (HMAC-SHA256) et a duree de vie courte.
 *
 * Empeche un tiers de forger un `state` pour rattacher sa boite mail au cabinet
 * d'un autre. Le callback doit en plus verifier que la session en cours est bien
 * celle qui a demarre le flux (voir `verifyOAuthState`).
 */

import crypto from 'crypto';

const TTL_MS = 10 * 60 * 1000;

export interface OAuthStatePayload {
  tenantId: string;
  userId: string;
  provider: string;
}

/** Longueur minimale du secret de signature (256 bits encodes en texte). */
const MIN_SECRET_LENGTH = 32;

/**
 * Secret dedie a la signature du state OAuth. Volontairement distinct de NEXTAUTH_SECRET
 * (un secret = un usage) : absent ou trop court, le flux OAuth ne demarre pas.
 */
function secret(): string | null {
  const value = process.env.OAUTH_STATE_SECRET;
  return value && value.length >= MIN_SECRET_LENGTH ? value : null;
}

/** Signature d'integrite (HMAC-SHA256) du state : donnees non secretes, cle serveur. Pas un hachage de mot de passe. */
function sign(body: string, key: string): string {
  return crypto.createHmac('sha256', key).update(body).digest('base64url');
}

/** Retourne null si aucun secret n'est configure (echec ferme : le flux ne demarre pas). */
export function createOAuthState(payload: OAuthStatePayload): string | null {
  const key = secret();
  if (!key) return null;
  const body = Buffer.from(
    JSON.stringify({ ...payload, nonce: crypto.randomBytes(12).toString('hex'), exp: Date.now() + TTL_MS })
  ).toString('base64url');
  return `${body}.${sign(body, key)}`;
}

/**
 * Verifie signature, expiration, fournisseur et correspondance avec la session.
 * Retourne le contenu du state, ou null pour tout echec.
 */
export function verifyOAuthState(
  state: string | null | undefined,
  expected: { provider: string; tenantId: string; userId: string }
): OAuthStatePayload | null {
  const key = secret();
  if (!key || !state) return null;

  const [body, sig, extra] = state.split('.');
  if (!body || !sig || extra !== undefined) return null;

  const good = Buffer.from(sign(body, key));
  const given = Buffer.from(sig);
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;

  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    if (data.provider !== expected.provider) return null;
    if (data.tenantId !== expected.tenantId || data.userId !== expected.userId) return null;
    return { tenantId: data.tenantId, userId: data.userId, provider: data.provider };
  } catch {
    return null;
  }
}
