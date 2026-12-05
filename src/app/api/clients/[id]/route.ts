import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { withTenantContextTransaction } from '@/lib/prisma';
import { cacheThrough, cacheDelete } from '@/lib/cache';
import { logger } from '@/lib/logger';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** Roles du cabinet autorises a consulter un client (jamais les clients eux-memes). */
const READ_ROLES = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE', 'COMPTABLE', 'SUPER_ADMIN']);
/** Roles autorises a modifier ou desactiver un client. */
const WRITE_ROLES = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE', 'SUPER_ADMIN']);

/** Champs modifiables. Exclus : id, tenantId, createdAt, updatedAt. */
const PATCHABLE_TEXT = [
  'civilite', 'firstName', 'lastName', 'nomNaissance', 'prenomUsuel', 'email', 'emailSecondaire',
  'situationFamiliale', 'profession', 'phone', 'phoneSecondaire', 'telephoneUrgence', 'lieuNaissance',
  'nationality', 'nationaliteOrigine', 'address', 'codePostal', 'ville', 'pays', 'passportNumber',
  'passportCountry', 'status',
] as const;
const PATCHABLE_DATES = ['dateOfBirth', 'passportExpiry'] as const;
const REQUIRED_NON_NULL = new Set(['firstName', 'lastName', 'email', 'pays', 'status']);

type Access = { tenantId: string; role: string; userId: string; email: string };

async function resolveTenantAccess(
  requestedTenantId: string | null,
  allowedRoles: Set<string>
): Promise<Access | { error: NextResponse }> {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return { error: NextResponse.json({ error: 'Non authentifie' }, { status: 401 }) };
  }

  const user = session.user as any;
  const role = String(user.role || '').toUpperCase();
  if (!allowedRoles.has(role)) {
    return { error: NextResponse.json({ error: 'Acces interdit' }, { status: 403 }) };
  }
  const base = { role, userId: user.id as string, email: (user.email as string) || 'not-recorded' };

  if (role === 'SUPER_ADMIN') {
    if (!requestedTenantId) {
      return { error: NextResponse.json({ error: 'tenantId requis' }, { status: 400 }) };
    }
    return { tenantId: requestedTenantId, ...base };
  }

  const sessionTenantId = user.tenantId as string | undefined;
  if (!sessionTenantId) {
    return { error: NextResponse.json({ error: 'Tenant non trouve' }, { status: 403 }) };
  }
  if (requestedTenantId && requestedTenantId !== sessionTenantId) {
    return { error: NextResponse.json({ error: 'Acces interdit' }, { status: 403 }) };
  }
  return { tenantId: sessionTenantId, ...base };
}

/**
 * GET /api/clients/[id]
 * Client du cabinet avec ses dossiers et factures recents.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: clientId } = await params;
    const { searchParams } = new URL(request.url);
    const includeDossiers = searchParams.get('includeDossiers') !== 'false';
    const includeFactures = searchParams.get('includeFactures') !== 'false';

    const access = await resolveTenantAccess(searchParams.get('tenantId'), READ_ROLES);
    if ('error' in access) return access.error;
    const { tenantId } = access;

    const cacheKey = `client:${tenantId}:${clientId}:${includeDossiers}:${includeFactures}`;

    const row: any = await cacheThrough(
      cacheKey,
      async () =>
        withTenantContextTransaction(tenantId, tx =>
          tx.client.findFirst({
            where: { id: clientId, tenantId },
            include: {
              Dossier: includeDossiers
                ? {
                    orderBy: { createdAt: 'desc' },
                    take: 20,
                    select: {
                      id: true, numero: true, objet: true, typeDossier: true,
                      statut: true, priorite: true, createdAt: true, updatedAt: true,
                    },
                  }
                : false,
              Facture: includeFactures
                ? {
                    orderBy: { dateEmission: 'desc' },
                    take: 20,
                    select: {
                      id: true, numero: true, montantHT: true, montantTTC: true,
                      statut: true, dateEmission: true, dateEcheance: true,
                    },
                  }
                : false,
              _count: { select: { Dossier: true, Facture: true, Document: true } },
            },
          })
        ),
      'WARM'
    );

    if (!row) {
      return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
    }

    const { Dossier, Facture, _count, ...fields } = row;
    const client = {
      ...fields,
      dossiers: Array.isArray(Dossier)
        ? Dossier.map((d: any) => ({ ...d, titre: d.objet, type: d.typeDossier, status: d.statut }))
        : undefined,
      factures: Facture,
      _count: { dossiers: _count.Dossier, factures: _count.Facture, documents: _count.Document },
    };
    const stats = {
      totalDossiers: _count.Dossier,
      totalFactures: _count.Facture,
      totalDocuments: _count.Document,
    };

    return NextResponse.json({ client, stats });
  } catch (error) {
    logger.error('Erreur GET client', error instanceof Error ? error : undefined, {
      route: '/api/clients/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/**
 * PATCH /api/clients/[id]
 * Met a jour les champs autorises d'un client. La modification est tracee dans AuditLog.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: clientId } = await params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Corps de requete invalide' }, { status: 400 });
    }

    const access = await resolveTenantAccess(body.tenantId ?? null, WRITE_ROLES);
    if ('error' in access) return access.error;
    const { tenantId } = access;

    const data: Record<string, unknown> = {};
    for (const key of PATCHABLE_TEXT) {
      const value = body[key];
      if (value === undefined) continue;
      if (value === null ? REQUIRED_NON_NULL.has(key) : typeof value !== 'string') {
        return NextResponse.json({ error: `Champ invalide : ${key}` }, { status: 400 });
      }
      data[key] = value;
    }
    for (const key of PATCHABLE_DATES) {
      if (body[key] === undefined) continue;
      if (body[key] === null) { data[key] = null; continue; }
      const d = new Date(body[key]);
      if (Number.isNaN(d.getTime())) {
        return NextResponse.json({ error: `Date invalide : ${key}` }, { status: 400 });
      }
      data[key] = d;
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Aucun champ modifiable fourni' }, { status: 400 });
    }

    const updated = await withTenantContextTransaction(tenantId, async tx => {
      const existing = await tx.client.findFirst({ where: { id: clientId, tenantId }, select: { id: true } });
      if (!existing) return null;

      const client = await tx.client.update({
        where: { id: clientId },
        data: { ...data, updatedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId: access.userId,
          userEmail: access.email,
          userRole: access.role,
          action: 'UPDATE',
          entityType: 'CLIENT',
          entityId: clientId,
          newValue: JSON.stringify({ fields: Object.keys(data) }),
        },
      });
      return client;
    });

    if (!updated) {
      return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
    }

    await cacheDeleteClient(tenantId, clientId);
    return NextResponse.json({ client: updated, message: 'Client mis a jour' });
  } catch (error) {
    logger.error('Erreur PATCH client', error instanceof Error ? error : undefined, {
      route: '/api/clients/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/**
 * DELETE /api/clients/[id]
 * Desactive un client (status inactive). Suppression definitive reservee aux administrateurs (?hard=true)
 * et refusee si le client a des dossiers. Les deux operations sont tracees dans AuditLog.
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: clientId } = await params;
    const { searchParams } = new URL(request.url);
    const hardDelete = searchParams.get('hard') === 'true';

    const access = await resolveTenantAccess(searchParams.get('tenantId'), WRITE_ROLES);
    if ('error' in access) return access.error;
    const { tenantId, role } = access;

    if (hardDelete && !new Set(['ADMIN', 'SUPER_ADMIN']).has(role)) {
      return NextResponse.json({ error: 'Acces interdit' }, { status: 403 });
    }

    const deletion = await withTenantContextTransaction(tenantId, async tx => {
      const existing = await tx.client.findFirst({
        where: { id: clientId, tenantId },
        include: { _count: { select: { Dossier: true } } },
      });
      if (!existing) return { status: 'not-found' as const };
      if (existing._count.Dossier > 0 && hardDelete) return { status: 'has-dossiers' as const };

      // Trace d'abord : si le journal echoue, rien n'est modifie.
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId: access.userId,
          userEmail: access.email,
          userRole: role,
          action: hardDelete ? 'DELETE' : 'UPDATE',
          entityType: 'CLIENT',
          entityId: clientId,
          newValue: JSON.stringify({ hard: hardDelete, status: hardDelete ? 'deleted' : 'inactive' }),
        },
      });

      if (hardDelete) {
        await tx.client.delete({ where: { id: clientId } });
      } else {
        await tx.client.update({ where: { id: clientId }, data: { status: 'inactive', updatedAt: new Date() } });
      }
      return { status: 'deleted' as const };
    });

    if (deletion.status === 'not-found') {
      return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
    }
    if (deletion.status === 'has-dossiers') {
      return NextResponse.json(
        { error: 'Impossible de supprimer un client avec des dossiers' },
        { status: 400 }
      );
    }

    await cacheDeleteClient(tenantId, clientId);
    return NextResponse.json({
      message: hardDelete ? 'Client supprime definitivement' : 'Client desactive',
      deleted: hardDelete,
      deactivated: !hardDelete,
    });
  } catch (error) {
    logger.error('Erreur DELETE client', error instanceof Error ? error : undefined, {
      route: '/api/clients/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/** Invalide toutes les variantes de cache d'un client. */
async function cacheDeleteClient(tenantId: string, clientId: string) {
  for (const d of [true, false]) {
    for (const f of [true, false]) {
      await cacheDelete(`client:${tenantId}:${clientId}:${d}:${f}`);
    }
  }
}
