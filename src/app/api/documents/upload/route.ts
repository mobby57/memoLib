import { checkRateLimit, getClientIP } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';
import { getSecurePrisma } from '@/lib/prisma';;
import { scanDocumentAsync } from '@/lib/security/antivirus';
import { randomUUID } from 'crypto';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import {
  DocumentStorageUnavailableError,
  deleteDocumentObject,
  storeEncryptedDocument,
} from '@/lib/security/document-storage';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

// Configuration
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
];

const DANGEROUS_EXTENSIONS = new Set([
  'exe',
  'dll',
  'bat',
  'cmd',
  'com',
  'scr',
  'msi',
  'js',
  'jse',
  'vbs',
  'vbe',
  'ps1',
  'psm1',
  'jar',
  'sh',
  'php',
  'py',
  'rb',
  'pl',
]);

const uploadPayloadSchema = z.object({
  dossierId: z.string().trim().min(1).max(100),
  type: z.string().trim().min(1).max(100).default('document'),
  description: z.string().trim().max(1000).default(''),
});

const listQuerySchema = z.object({
  dossierId: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

function buildRateLimitIdentifier(request: NextRequest, userId?: string): string {
  if (userId) {
    return `user:${userId}`;
  }

  return `ip:${getClientIP(request)}`;
}

function withRateLimitHeaders(
  response: NextResponse,
  rateInfo: { remaining: number; reset: Date; limit: number }
): NextResponse {
  response.headers.set('X-RateLimit-Limit', String(rateInfo.limit));
  response.headers.set('X-RateLimit-Remaining', String(rateInfo.remaining));
  response.headers.set('X-RateLimit-Reset', rateInfo.reset.toISOString());
  return response;
}

function sanitizeFileName(fileName: string): string {
  return fileName
    .replace(/[\\/]/g, '_')
    .replace(/[^a-zA-Z0-9._()\- ]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
}

function getFileExtension(fileName: string): string {
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot < 0 || lastDot === fileName.length - 1) {
    return '';
  }

  return fileName.slice(lastDot + 1).toLowerCase();
}

function detectMimeTypeFromBuffer(buffer: Buffer): string | null {
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46
  ) {
    return 'application/pdf';
  }

  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function looksLikePlainText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (sample.length === 0) {
    return true;
  }

  let nonTextBytes = 0;
  for (const b of sample) {
    const isControlAllowed = b === 9 || b === 10 || b === 13;
    const isPrintableAscii = b >= 32 && b <= 126;
    const isUtf8HighByte = b >= 128;
    if (!isControlAllowed && !isPrintableAscii && !isUtf8HighByte) {
      nonTextBytes += 1;
    }
  }

  return nonTextBytes / sample.length < 0.02;
}

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * POST /api/documents/upload
 * Upload un document pour un dossier
 * NOTE: Stockage fichiers en attente de configuration Vercel Blob
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getServerSessionCompat();

    if (!session?.user) {
      return NextResponse.json({ error: 'Non authentifiÃ©' }, { status: 401 });
    }

    const user = session.user as {
      tenantId?: string;
      id?: string;
      role?: string;
      clientId?: string | null;
    };
    const tenantId = user.tenantId;
    const userId = user.id;
    const isClient = user.role === 'CLIENT';
    const staffRoles = new Set([
      'ADMIN',
      'AVOCAT',
      'ASSOCIE',
      'COLLABORATEUR',
      'SECRETAIRE',
      'COMPTABLE',
    ]);

    if (!tenantId || !userId || (!isClient && !staffRoles.has(user.role ?? ''))) {
      return NextResponse.json({ error: 'Accès interdit' }, { status: 403 });
    }
    if (isClient && !user.clientId) {
      return NextResponse.json({ error: 'Accès interdit' }, { status: 403 });
    }
    const prisma = await getSecurePrisma();

    const rateInfo = await checkRateLimit(buildRateLimitIdentifier(request, userId), 'default');
    if (!rateInfo.success) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Trop de requÃªtes. RÃ©essayez plus tard.' }, { status: 429 }),
        rateInfo
      );
    }

    const formData = await request.formData();
    const fileEntry = formData.get('file');

    const payloadResult = uploadPayloadSchema.safeParse({
      dossierId: formData.get('dossierId') ?? undefined,
      type: formData.get('type') ?? undefined,
      description: formData.get('description') ?? undefined,
    });

    if (!payloadResult.success) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'ParamÃ¨tres invalides' }, { status: 400 }),
        rateInfo
      );
    }

    const { dossierId, type, description } = payloadResult.data;

    if (!(fileEntry instanceof File)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Fichier requis' }, { status: 400 }),
        rateInfo
      );
    }

    const file = fileEntry;

    const safeFileName = sanitizeFileName(file.name);

    // Validation taille
    if (file.size > MAX_FILE_SIZE) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: `Fichier trop volumineux (max ${MAX_FILE_SIZE / 1024 / 1024}MB)` },
          { status: 400 }
        ),
        rateInfo
      );
    }

    // Validation type MIME dÃ©clarÃ©
    if (!ALLOWED_TYPES.includes(file.type)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Type de fichier non autorisÃ©' }, { status: 400 }),
        rateInfo
      );
    }

    const extension = getFileExtension(safeFileName);
    if (extension && DANGEROUS_EXTENSIONS.has(extension)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Extension de fichier interdite' }, { status: 400 }),
        rateInfo
      );
    }

    // VÃ©rifier que le dossier appartient au tenant
    const dossier = await prisma.dossier.findFirst({
      where: {
        id: dossierId,
        tenantId,
        ...(isClient ? { clientId: user.clientId! } : {}),
      },
      select: { id: true },
    });

    if (!dossier) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Dossier non trouvÃ© ou accÃ¨s interdit' }, { status: 404 }),
        rateInfo
      );
    }

    // GÃ©nÃ©rer ID unique
    const uniqueId = randomUUID();

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    const detectedMime = detectMimeTypeFromBuffer(buffer);
    if (detectedMime && detectedMime !== file.type) {
      return withRateLimitHeaders(
        NextResponse.json(
          { error: 'Le contenu du fichier ne correspond pas au type MIME dÃ©clarÃ©' },
          { status: 400 }
        ),
        rateInfo
      );
    }

    if (file.type === 'text/plain' && !looksLikePlainText(buffer)) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Le contenu du fichier texte est invalide' }, { status: 400 }),
        rateInfo
      );
    }

    let storageKey: string;
    try {
      storageKey = await storeEncryptedDocument(tenantId, uniqueId, 'documents', buffer);
    } catch (storageError) {
      if (storageError instanceof DocumentStorageUnavailableError) {
        return withRateLimitHeaders(
          NextResponse.json({ error: 'Coffre-fort documentaire indisponible' }, { status: 503 }),
          rateInfo
        );
      }
      throw storageError;
    }

    // Sauvegarder les mÃ©tadonnÃ©es en base
    let document;
    try {
      document = await prisma.document.create({
        data: {
          id: uniqueId,
          tenantId,
          filename: safeFileName,
          originalName: safeFileName,
          mimeType: file.type,
          size: file.size,
          storageKey,
          category: type,
          description: description || null,
          dossierId,
          uploadedBy: userId!,
          antivirusStatus: 'PENDING',
        },
      });
    } catch (databaseError) {
      await deleteDocumentObject(storageKey);
      throw databaseError;
    }

    void scanDocumentAsync({
      documentId: document.id,
      tenantId,
      mimeType: file.type,
      buffer,
    });

    logger.info('[UPLOAD] Document enregistré dans le coffre chiffré', {
      id: uniqueId,
    });

    return withRateLimitHeaders(
      NextResponse.json({
        success: true,
        document: {
          id: document.id,
          fileName: document.filename,
          fileType: document.mimeType,
          fileSize: document.size,
          type: document.category,
          description: document.description,
          antivirusStatus: document.antivirusStatus,
        },
      }),
      rateInfo
    );
  } catch (error) {
    logger.error('[UPLOAD] Erreur:', {
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json({ error: "Erreur lors de l'upload" }, { status: 500 });
  }
}

/**
 * GET /api/documents/upload
 * Liste les documents d'un dossier
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getServerSessionCompat();

    if (!session?.user) {
      return NextResponse.json({ error: 'Non authentifiÃ©' }, { status: 401 });
    }

    const user = session.user as {
      tenantId?: string;
      id?: string;
      role?: string;
      clientId?: string | null;
    };
    const tenantId = user.tenantId;
    const userId = user.id;
    const isClient = user.role === 'CLIENT';
    const staffRoles = new Set([
      'ADMIN',
      'AVOCAT',
      'ASSOCIE',
      'COLLABORATEUR',
      'SECRETAIRE',
      'COMPTABLE',
    ]);

    if (!tenantId || !userId || (!isClient && !staffRoles.has(user.role ?? ''))) {
      return NextResponse.json({ error: 'Accès interdit' }, { status: 403 });
    }
    if (isClient && !user.clientId) {
      return NextResponse.json({ error: 'Accès interdit' }, { status: 403 });
    }
    const prisma = await getSecurePrisma();

    const rateInfo = await checkRateLimit(buildRateLimitIdentifier(request, userId), 'default');
    if (!rateInfo.success) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Trop de requÃªtes. RÃ©essayez plus tard.' }, { status: 429 }),
        rateInfo
      );
    }

    const { searchParams } = new URL(request.url);
    const queryResult = listQuerySchema.safeParse({
      dossierId: searchParams.get('dossierId') ?? undefined,
      limit: searchParams.get('limit') ?? undefined,
    });

    if (!queryResult.success) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'ParamÃ¨tres de requÃªte invalides' }, { status: 400 }),
        rateInfo
      );
    }

    const { dossierId, limit } = queryResult.data;

    const dossier = await prisma.dossier.findFirst({
      where: {
        id: dossierId,
        tenantId,
        ...(isClient ? { clientId: user.clientId! } : {}),
      },
      select: { id: true },
    });

    if (!dossier) {
      return withRateLimitHeaders(
        NextResponse.json({ error: 'Dossier non trouvÃ© ou accÃ¨s interdit' }, { status: 404 }),
        rateInfo
      );
    }

    const documents = await prisma.document.findMany({
      where: { dossierId },
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        filename: true,
        originalName: true,
        mimeType: true,
        category: true,
        description: true,
        size: true,
        dossierId: true,
        antivirusStatus: true,
        antivirusScannedAt: true,
        createdAt: true,
      },
    });

    return withRateLimitHeaders(
      NextResponse.json({
        documents,
        total: documents.length,
      }),
      rateInfo
    );
  } catch (error) {
    logger.error('[DOCUMENTS] Erreur:', { error });
    return NextResponse.json({ error: 'Erreur lors de la rÃ©cupÃ©ration' }, { status: 500 });
  }
}

