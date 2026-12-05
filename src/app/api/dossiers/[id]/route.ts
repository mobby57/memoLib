// @ts-nocheck
import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { randomUUID } from 'crypto';
import { withTenantContext, withTenantContextTransaction } from '@/lib/prisma';
import { cacheDelete } from '@/lib/cache';
import { logger } from '@/lib/logger';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/dossiers/[id]
 * RÃ©cupÃ¨re un dossier spÃ©cifique par son ID
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id: dossierId } = await params;
    const session = await getServerSessionCompat();
    if (!session?.user) {
      return NextResponse.json({ error: 'Non authentifiÃ©' }, { status: 401 });
    }
    const tenantId = session.user.tenantId;

    if (!tenantId || !['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE', 'COMPTABLE'].includes(session.user.role)) {
      return NextResponse.json({ error: 'AccÃ¨s refusÃ©' }, { status: 403 });
    }

    const dossier = await withTenantContext(tenantId, transaction =>
        transaction.dossier.findFirst({
          where: { id: dossierId, tenantId },
          include: {
            Client: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
            Document: {
              orderBy: { createdAt: 'desc' },
              take: 50,
              select: {
                id: true,
                originalName: true,
                category: true,
                antivirusStatus: true,
                createdAt: true,
              },
            },
            LegalDeadline: {
              orderBy: { dueDate: 'asc' },
            },
          },
        })
    );

    if (!dossier) {
      return NextResponse.json({ error: 'Dossier non trouvÃ©' }, { status: 404 });
    }

    const { Client, Document, LegalDeadline, ...fields } = dossier;
    return NextResponse.json(
      { dossier: { ...fields, client: Client, documents: Document, delais: LegalDeadline } },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    logger.error('Erreur GET dossier', new Error(error instanceof Error ? error.name : 'UnknownError'), {
      route: '/api/dossiers/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/** Roles du cabinet autorises a modifier ou archiver un dossier (jamais les clients). */
const MUTATION_ROLES = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE']);

/** Champs modifiables. Exclus volontairement : tenantId, clientId, numero, confidentialMode, billedAt, compteurs de checklist. */
const PATCHABLE_TEXT = [
  'typeDossier', 'articleCeseda', 'categorieJuridique', 'statut', 'priorite', 'phase', 'juridiction',
  'numeroJuridiction', 'typeRecours', 'objet', 'description', 'notes', 'collaborateurs', 'outcome', 'outcomeNotes',
] as const;
const PATCHABLE_DATES = ['dateOuverture', 'dateEcheance', 'dateProchaineEtape', 'dateCloture', 'outcomeDate'] as const;

async function requireMutationAccess() {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return { error: NextResponse.json({ error: 'Non authentifie' }, { status: 401 }) };
  }
  const user = session.user as any;
  if (!user.tenantId || !MUTATION_ROLES.has(user.role)) {
    return { error: NextResponse.json({ error: 'Acces refuse' }, { status: 403 }) };
  }
  return { user, tenantId: user.tenantId as string };
}

/**
 * PATCH /api/dossiers/[id]
 * Met a jour les champs autorises d'un dossier du cabinet. La modification est tracee dans AuditLog.
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: dossierId } = await params;
    const access = await requireMutationAccess();
    if ('error' in access) return access.error;
    const { user, tenantId } = access;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Corps de requete invalide' }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    for (const key of PATCHABLE_TEXT) {
      if (body[key] === undefined) continue;
      if (body[key] !== null && typeof body[key] !== 'string') {
        return NextResponse.json({ error: `Champ invalide : ${key}` }, { status: 400 });
      }
      data[key] = body[key];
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
    if (body.responsableId !== undefined) {
      if (body.responsableId !== null && typeof body.responsableId !== 'string') {
        return NextResponse.json({ error: 'Champ invalide : responsableId' }, { status: 400 });
      }
      data.responsableId = body.responsableId;
    }
    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: 'Aucun champ modifiable fourni' }, { status: 400 });
    }

    const result = await withTenantContextTransaction(tenantId, async tx => {
      const existing = await tx.dossier.findFirst({ where: { id: dossierId, tenantId } });
      if (!existing) return { status: 'not-found' as const };

      if (typeof data.responsableId === 'string') {
        const member = await tx.user.findFirst({ where: { id: data.responsableId, tenantId }, select: { id: true } });
        if (!member) return { status: 'bad-responsable' as const };
      }

      const dossier = await tx.dossier.update({
        where: { id: dossierId },
        data: { ...data, updatedAt: new Date() },
        include: { Client: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });

      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId: user.id,
          userEmail: user.email || 'not-recorded',
          userRole: user.role,
          action: 'UPDATE',
          entityType: 'DOSSIER',
          entityId: dossierId,
          newValue: JSON.stringify({ fields: Object.keys(data) }),
        },
      });
      return { status: 'ok' as const, dossier };
    });

    if (result.status === 'not-found') {
      return NextResponse.json({ error: 'Dossier non trouve' }, { status: 404 });
    }
    if (result.status === 'bad-responsable') {
      return NextResponse.json({ error: 'Responsable introuvable' }, { status: 404 });
    }

    await cacheDelete(`dossier:${tenantId}:${dossierId}`);
    const { Client, ...fields } = result.dossier;
    return NextResponse.json({ dossier: { ...fields, client: Client }, message: 'Dossier mis a jour' });
  } catch (error) {
    logger.error('Erreur PATCH dossier', error instanceof Error ? error : undefined, {
      route: '/api/dossiers/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

/**
 * DELETE /api/dossiers/[id]
 * Archive un dossier (statut ARCHIVE). Suppression definitive reservee aux administrateurs (?hard=true).
 * Les deux operations sont tracees dans AuditLog.
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: dossierId } = await params;
    const access = await requireMutationAccess();
    if ('error' in access) return access.error;
    const { user, tenantId } = access;

    const hardDelete = new URL(request.url).searchParams.get('hard') === 'true';
    if (hardDelete && !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
      return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });
    }

    const found = await withTenantContextTransaction(tenantId, async tx => {
      const existing = await tx.dossier.findFirst({ where: { id: dossierId, tenantId } });
      if (!existing) return false;

      // Trace d'abord : si le journal echoue, rien n'est supprime ni archive.
      await tx.auditLog.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId: user.id,
          userEmail: user.email || 'not-recorded',
          userRole: user.role,
          action: hardDelete ? 'DELETE' : 'ARCHIVE',
          entityType: 'DOSSIER',
          entityId: dossierId,
          newValue: JSON.stringify({ numero: existing.numero, hard: hardDelete }),
        },
      });

      if (hardDelete) {
        await tx.dossier.delete({ where: { id: dossierId } });
      } else {
        await tx.dossier.update({ where: { id: dossierId }, data: { statut: 'ARCHIVE', updatedAt: new Date() } });
      }
      return true;
    });

    if (!found) {
      return NextResponse.json({ error: 'Dossier non trouve' }, { status: 404 });
    }

    await cacheDelete(`dossier:${tenantId}:${dossierId}`);
    return NextResponse.json({
      message: hardDelete ? 'Dossier supprime definitivement' : 'Dossier archive',
      deleted: hardDelete,
      archived: !hardDelete,
    });
  } catch (error) {
    logger.error('Erreur DELETE dossier', error instanceof Error ? error : undefined, {
      route: '/api/dossiers/[id]',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}