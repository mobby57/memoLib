// @ts-nocheck
import { randomUUID } from 'node:crypto';
import { cacheDelete, cacheInvalidatePattern, cacheThrough, TTL_TIERS } from '@/lib/cache';
import { logger } from '@/lib/logger';
import { prisma, withTenantContextTransaction } from '@/lib/prisma';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { NextRequest, NextResponse } from 'next/server';
import { createClientSchema, updateClientSchema, type CreateClientInput } from '@/lib/validation/api-schemas';
import { validateRequest, validateQuery, parseAndValidate } from '@/lib/validation/request-validator';
import { paginationSchema } from '@/lib/validation/api-schemas';
import { redactSensitiveData, formatErrorForLogging } from '@/lib/security/sensitive-data-redaction';

function mapPrismaErrorToHttp(error: unknown): { status: number; message: string } | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : null;

  if (code === 'P2002') {
      return { status: 409, message: 'Conflit de donnees' };
  }
  if (code === 'P2025') {
      return { status: 404, message: 'Ressource non trouvee' };
  }

  return null;
}

async function resolveTenantAccess(requestedTenantId: string | null): Promise<
  | { tenantId: string; role: string }
  | { error: NextResponse }
> {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return { error: NextResponse.json({ error: 'Non authentifie' }, { status: 401 }) };
  }

  const role = String((session.user as any).role || '').toUpperCase();
  const sessionTenantId = (session.user as any).tenantId as string | undefined;

  if (role === 'SUPER_ADMIN') {
    if (!requestedTenantId) {
      return { error: NextResponse.json({ error: 'tenantId requis' }, { status: 400 }) };
    }
    return { tenantId: requestedTenantId, role };
  }

  if (!sessionTenantId) {
    return { error: NextResponse.json({ error: 'Tenant non trouve' }, { status: 403 }) };
  }

  if (requestedTenantId && requestedTenantId !== sessionTenantId) {
    return { error: NextResponse.json({ error: 'Acces interdit' }, { status: 403 }) };
  }

  return { tenantId: sessionTenantId, role };
}

// GET - Liste des clients d'un tenant
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedTenantId = searchParams.get('tenantId');
    const clientId = searchParams.get('id');
    const search = searchParams.get('search');
    const status = searchParams.get('status');
    const limit = Math.max(1, parseInt(searchParams.get('limit') || '100', 10) || 100);
    const offset = Math.max(0, parseInt(searchParams.get('offset') || '0', 10) || 0);

    const access = await resolveTenantAccess(requestedTenantId);
    if ('error' in access) {
      return access.error;
    }

    const tenantId = access.tenantId;

    // Recuperer un client specifique (avec cache)
    if (clientId) {
      const client = await cacheThrough(
        `client:${tenantId}:${clientId}`,
        async () => {
          return withTenantContextTransaction(tenantId, tx =>
            tx.client.findFirst({
              where: { id: clientId, tenantId },
              include: {
                dossiers: true,
                emails: { take: 10, orderBy: { receivedAt: 'desc' } },
                factures: { take: 10, orderBy: { dateEmission: 'desc' } },
                _count: { select: { dossiers: true, emails: true, factures: true } },
              },
            })
          );
        },
        'WARM'
      );

      if (!client) {
        return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
      }
      return NextResponse.json({ client });
    }

    // Liste avec cache (seulement si pas de recherche)
    const cacheKey = search ? null : `clients:${tenantId}:${status || 'all'}:${limit}:${offset}`;

    const fetchClients = async () => {
      const where: Record<string, unknown> = search
        ? {
            AND: [
              { tenantId },
              ...(status ? [{ status }] : []),
              {
                OR: [
                  { firstName: { contains: search, mode: 'insensitive' } },
                  { lastName: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : { tenantId, ...(status && { status }) };

      const [clients, total] = await withTenantContextTransaction(tenantId, tx =>
        Promise.all([
          tx.client.findMany({
            where,
            include: {
              _count: { select: { dossiers: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: limit,
            skip: offset,
          }),
          tx.client.count({ where }),
        ])
      );

      return { clients, total, hasMore: offset + clients.length < total };
    };

    const result = cacheKey
      ? await cacheThrough(cacheKey, fetchClients, 'HOT')
      : await fetchClients();

    return NextResponse.json(result);
  } catch (error) {
    logger.error('Erreur GET clients', formatErrorForLogging(error), {
      route: '/api/clients',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// POST - Creer un nouveau client
export async function POST(request: NextRequest) {
  try {
    // Validate request body with Zod
    const validation = await parseAndValidate<CreateClientInput>(request, createClientSchema);
    if (!validation.valid) {
      return validation.response;
    }

    const {
      tenantId,
      firstName,
      lastName,
      email,
      phone,
      address,
      codePostal,
      ville,
      dateOfBirth,
      nationality,
      civilite,
    } = validation.data;

    const access = await resolveTenantAccess((tenantId as string | null) || null);
    if ('error' in access) {
      return access.error;
    }
    const effectiveTenantId = access.tenantId;

    // Verifier si le client existe deja
    const parsedDate =
      typeof dateOfBirth === 'string' && dateOfBirth.trim().length > 0
        ? new Date(dateOfBirth)
        : null;
    if (parsedDate && isNaN(parsedDate.getTime())) {
      return NextResponse.json({ error: 'Format dateOfBirth invalide' }, { status: 400 });
    }

    const creation = await withTenantContextTransaction(effectiveTenantId, async tx => {
        const existing = await tx.client.findUnique({
          where: { tenantId_email: { tenantId: effectiveTenantId, email } },
        });
        if (existing) return { conflict: true as const };

        // Client.id n'a pas de valeur par defaut et Client.updatedAt n'est pas automatique dans le schema :
        // sans eux, Prisma refusait la creation (le fichier est en @ts-nocheck, rien ne le signalait).
        const client = await tx.client.create({
          data: {
            id: randomUUID(),
            tenantId: effectiveTenantId,
            firstName,
            lastName,
            email,
            phone,
            address,
            codePostal,
            ville,
            dateOfBirth: parsedDate,
            nationality,
            civilite,
            updatedAt: new Date(),
          },
        });

        await tx.tenant.update({
          where: { id: effectiveTenantId },
          data: { currentClients: { increment: 1 } },
        });

        return { conflict: false as const, client };
    }, { timeout: 30000 });

    if (creation.conflict) {
      return NextResponse.json({ error: 'Un client avec cet email existe deja' }, { status: 409 });
    }

    // Invalider le cache des listes clients
    await cacheInvalidatePattern(`clients:${effectiveTenantId}:*`);

    return NextResponse.json({ success: true, client: creation.client });
  } catch (error) {
    const mapped = mapPrismaErrorToHttp(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }

    logger.error('Erreur POST client', error instanceof Error ? error : undefined, {
      route: '/api/clients',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// PATCH - Mettre a jour un client
export async function PATCH(request: NextRequest) {
  try {
    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
    }

    const {
      clientId,
      tenantId: requestedTenantId,
      firstName,
      lastName,
      phone,
      address,
      codePostal,
      ville,
      dateOfBirth,
      nationality,
      civilite,
      status,
    } = body;

    if (!clientId) {
      return NextResponse.json({ error: 'clientId requis' }, { status: 400 });
    }

    const access = await resolveTenantAccess(
      typeof requestedTenantId === 'string' ? requestedTenantId : null
    );
    if ('error' in access) {
      return access.error;
    }
    const effectiveTenantId = access.tenantId;

    const updateData: Record<string, unknown> = {};
    if (firstName !== undefined) updateData.firstName = firstName;
    if (lastName !== undefined) updateData.lastName = lastName;
    if (phone !== undefined) updateData.phone = phone;
    if (address !== undefined) updateData.address = address;
    if (codePostal !== undefined) updateData.codePostal = codePostal;
    if (ville !== undefined) updateData.ville = ville;
    if (nationality !== undefined) updateData.nationality = nationality;
    if (civilite !== undefined) updateData.civilite = civilite;
    if (status !== undefined) updateData.status = status;

    if (dateOfBirth !== undefined) {
      const parsedDate =
        typeof dateOfBirth === 'string' && dateOfBirth.trim().length > 0
          ? new Date(dateOfBirth)
          : null;
      if (parsedDate && isNaN(parsedDate.getTime())) {
        return NextResponse.json({ error: 'Format dateOfBirth invalide' }, { status: 400 });
      }
      updateData.dateOfBirth = parsedDate;
    }

    const update = await withTenantContextTransaction(effectiveTenantId, async tx => {
      const existing = await tx.client.findFirst({
        where: { id: String(clientId), tenantId: effectiveTenantId },
      });
      if (!existing) return null;

      const client = await tx.client.update({
        where: { id: String(clientId) },
        data: updateData,
      });
      return { existing, client };
    });
    if (!update) {
      return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
    }

    // Invalider le cache du client et des listes
    await Promise.all([
      cacheDelete(`client:${effectiveTenantId}:${clientId}`),
      cacheInvalidatePattern(`clients:${effectiveTenantId}:*`),
    ]);

    return NextResponse.json({ success: true, client: update.client });
  } catch (error) {
    const mapped = mapPrismaErrorToHttp(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }

    logger.error('Erreur PATCH client', error instanceof Error ? error : undefined, {
      route: '/api/clients',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

// DELETE - Supprimer un client
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const clientId = searchParams.get('id');
    const requestedTenantId = searchParams.get('tenantId');

    if (!clientId) {
      return NextResponse.json({ error: 'id requis' }, { status: 400 });
    }

    const access = await resolveTenantAccess(requestedTenantId);
    if ('error' in access) {
      return access.error;
    }

    const effectiveTenantId = access.tenantId;
    const deleted = await withTenantContextTransaction(effectiveTenantId, async tx => {
      const client = await tx.client.findFirst({
        where: { id: clientId, tenantId: effectiveTenantId },
        select: { id: true },
      });
      if (!client) return false;

      await tx.client.delete({ where: { id: clientId } });
      await tx.tenant.update({
        where: { id: effectiveTenantId },
        data: { currentClients: { decrement: 1 } },
      });
      return true;
    });
    if (!deleted) {
      return NextResponse.json({ error: 'Client non trouve' }, { status: 404 });
    }

    // Invalider le cache
    await Promise.all([
      cacheDelete(`client:${effectiveTenantId}:${clientId}`),
      cacheInvalidatePattern(`clients:${effectiveTenantId}:*`),
    ]);

    return NextResponse.json({ success: true });
  } catch (error) {
    const mapped = mapPrismaErrorToHttp(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }

    logger.error('Erreur DELETE client', error instanceof Error ? error : undefined, {
      route: '/api/clients',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

