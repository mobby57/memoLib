/**
 * Bypass Clerk pour les tests E2E.
 *
 * Actif UNIQUEMENT si les 3 conditions sont reunies :
 *   1. NODE_ENV !== 'production'
 *   2. process.env.E2E_AUTH_BYPASS === '1'
 *   3. Header x-e2e-user present (base64 JSON avec userId)
 *
 * En production, retourne toujours null (no-op).
 */
import { headers } from 'next/headers';
import prisma from '@/lib/prisma';

export interface E2ESession {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    tenantId: string | null;
    tenantName: string | null;
    clientId: string | null;
  };
}

export async function getE2ESession(): Promise<E2ESession | null> {
  if (process.env.NODE_ENV === 'production') return null;
  if (process.env.E2E_AUTH_BYPASS !== '1') return null;

  const h = await headers();
  const encoded = h.get('x-e2e-user');
  if (!encoded) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64').toString('utf-8'));
    if (!payload?.userId || typeof payload.userId !== 'string') return null;

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        tenantId: true,
        clientId: true,
        tenant: { select: { id: true, name: true, status: true } },
      },
    });

    if (!user || user.status !== 'active') return null;
    if (user.tenantId && (!user.tenant || user.tenant.status !== 'active')) return null;

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        tenantId: user.tenantId,
        tenantName: user.tenant?.name ?? null,
        clientId: user.clientId,
      },
    };
  } catch {
    return null;
  }
}