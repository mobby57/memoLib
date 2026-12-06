import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { withTenantContextTransaction } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { readDocumentBytes } from '@/lib/security/document-storage';
import { buildDossierPdfPack } from '@/lib/dossiers/pdf-pack';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/** Roles du cabinet autorises a produire le PDF unique (jamais les clients). */
const PACK_ROLES = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE']);
const idSchema = z.string().trim().min(1).max(255);

/**
 * GET /api/dossiers/[id]/dossier-pdf[?documentIds=a,b,c]
 *
 * Genere un PDF unique : page de garde (sommaire, pieces manquantes, exclusions)
 * puis tous les documents disponibles du dossier (PDF et images JPEG/PNG).
 * Utilisable des que le dossier est complet, ou a la demande du cabinet.
 * Chaque generation est tracee dans le journal d'audit.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await getServerSessionCompat();
    if (!session?.user) return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });

    const { id: userId, tenantId, role, email } = session.user as {
      id: string; tenantId: string | null; role: string; email?: string;
    };
    if (!tenantId || !PACK_ROLES.has(role)) {
      return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });
    }

    const parsedId = idSchema.safeParse((await params).id);
    if (!parsedId.success) return NextResponse.json({ error: 'ID dossier invalide' }, { status: 400 });
    const dossierId = parsedId.data;

    const wanted = new URL(request.url).searchParams.get('documentIds');
    const wantedIds = wanted
      ? new Set(wanted.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 200))
      : null;

    // Type explicite : src/types/prisma.d.ts masque les types generes de Prisma,
    // l'inference du helper transactionnel retombe donc sur `{}`.
    type DossierPackRow = {
      numero: string;
      objet: string | null;
      Client: { firstName: string; lastName: string } | null;
      checklistItems: { label: string }[];
      Document: {
        id: string; originalName: string; filename: string; mimeType: string;
        category: string | null; antivirusStatus: string | null; storageKey: string;
      }[];
    };

    const dossier = await withTenantContextTransaction<DossierPackRow | null>(tenantId, (tx) =>
      tx.dossier.findFirst({
        where: { id: dossierId, tenantId },
        select: {
          numero: true,
          objet: true,
          Client: { select: { firstName: true, lastName: true } },
          checklistItems: {
            where: { required: true, status: 'missing' },
            orderBy: { order: 'asc' },
            select: { label: true },
          },
          Document: {
            where: { tenantId },
            orderBy: [{ category: 'asc' }, { createdAt: 'asc' }],
            select: {
              id: true, originalName: true, filename: true, mimeType: true,
              category: true, antivirusStatus: true, storageKey: true,
            },
          },
        },
      })
    );

    if (!dossier) return NextResponse.json({ error: 'Dossier introuvable' }, { status: 404 });

    const selected = wantedIds ? dossier.Document.filter((d) => wantedIds.has(d.id)) : dossier.Document;
    if (selected.length === 0) {
      return NextResponse.json({ error: 'Aucun document a rassembler' }, { status: 422 });
    }

    const pack = await buildDossierPdfPack({
      dossier: {
        numero: dossier.numero,
        objet: dossier.objet,
        clientName: dossier.Client ? `${dossier.Client.firstName} ${dossier.Client.lastName}` : '-',
      },
      missingPieces: dossier.checklistItems.map((i) => i.label),
      documents: selected.map((d) => ({
        id: d.id,
        name: d.originalName || d.filename,
        mimeType: d.mimeType,
        category: d.category,
        antivirusStatus: d.antivirusStatus,
        load: async () => new Uint8Array(await readDocumentBytes(d.storageKey)),
      })),
    });

    if (pack.included.length === 0) {
      return NextResponse.json(
        { error: 'Aucun document fusionnable', excluded: pack.excluded.map((e) => ({ id: e.id, reason: e.reason })) },
        { status: 422 }
      );
    }

    // Tracabilite : echec d'ecriture du journal = pas de PDF (le contenu est confidentiel).
    await withTenantContextTransaction(tenantId, (tx) =>
      tx.auditLog.create({
        data: {
          id: randomUUID(),
          tenantId,
          userId,
          userEmail: email || 'not-recorded',
          userRole: role,
          action: 'EXPORT',
          entityType: 'DOSSIER_PDF_PACK',
          entityId: dossierId,
          newValue: JSON.stringify({
            included: pack.included.map((d) => d.id),
            excluded: pack.excluded.map((d) => ({ id: d.id, reason: d.reason })),
            pages: pack.totalPages,
            missingPieces: dossier.checklistItems.length,
          }),
        },
      })
    );

    const safeNumero = dossier.numero.replace(/[^\w.-]/g, '_').slice(0, 80);
    return new NextResponse(Buffer.from(pack.bytes), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="Dossier_${safeNumero}.pdf"`,
        'Content-Length': String(pack.bytes.length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        Pragma: 'no-cache',
        'X-Pack-Included': String(pack.included.length),
        'X-Pack-Excluded': String(pack.excluded.length),
        'X-Pack-Complete': String(dossier.checklistItems.length === 0),
      },
    });
  } catch (error) {
    logger.error('[DOSSIER_PDF] Erreur', {
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json({ error: 'Generation du PDF impossible' }, { status: 503 });
  }
}
