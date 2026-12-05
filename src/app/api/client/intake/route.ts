import { auth } from '@clerk/nextjs/server';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { findActiveClientDossierGrant } from '@/lib/client-access';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { withTenantContextBatch } from '@/lib/prisma';
import { scanDocumentAsync } from '@/lib/security/antivirus';
import {
  DocumentStorageUnavailableError,
  deleteDocumentObject,
  storeEncryptedDocument,
} from '@/lib/security/document-storage';
import { billDossierUsage } from '@/lib/billing/usage-billing-safe';

const answersSchema = z.union([
  z.object({
    q1: z.string().trim().min(1).max(5000),
    q2: z.string().trim().min(1).max(5000),
  }).strict(),
  z.object({
    nom: z.string().trim().min(1).max(120),
    prenom: z.string().trim().min(1).max(120),
    adresse: z.string().trim().min(1).max(500),
    recit: z.string().trim().min(1).max(20_000),
  }).strict(),
]);

const intakeSchema = z.object({
  dossierId: z.string().trim().min(1).max(100),
  originalLang: z.enum(['fr', 'ar']),
  answers: answersSchema,
}).strict();

export const runtime = 'nodejs';

async function translateToFrench(text: string, sourceLang: string): Promise<string> {
  if (sourceLang === 'fr') return text;
  return `[Traduit de ${sourceLang.toUpperCase()}] : ${text}`;
}

export async function POST(request: Request) {
  const { userId: clerkUserId } = await auth();
  if (!clerkUserId) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(clerkUserId);
  if (!rateLimit.success) {
    return NextResponse.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide' }, { status: 400 });
  }

  const parsed = intakeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Données invalides', details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { dossierId, originalLang, answers } = parsed.data;
  const access = await findActiveClientDossierGrant(clerkUserId, dossierId);
  if (!access) {
    return NextResponse.json({ error: 'Accès refusé à ce dossier' }, { status: 403 });
  }

  const intake = {
    originalLang,
    original: answers,
    validationStatus: 'REQUIRED',
    ...('q1' in answers ? { translated: {
      q1: await translateToFrench(answers.q1, originalLang),
      q2: await translateToFrench(answers.q2, originalLang),
    } } : {}),
  };
  const buffer = Buffer.from(JSON.stringify(intake), 'utf8');
  const documentId = randomUUID();
  const filename = `${documentId}.json`;
  let storageKey: string | null = null;
  try {
    storageKey = await storeEncryptedDocument(
      access.grant.tenantId,
      documentId,
      'client-intake',
      buffer
    );

    await withTenantContextBatch(access.grant.tenantId, transaction => [
      transaction.document.create({
        data: {
          id: documentId,
          tenantId: access.grant.tenantId,
          dossierId,
          filename,
          originalName: `Formulaire d'admission (${originalLang.toUpperCase()}).json`,
          mimeType: 'application/json',
          size: buffer.byteLength,
          storageKey,
          category: 'client-intake',
          description: "Réponses au formulaire d'admission client",
          uploadedBy: access.user.id,
          antivirusStatus: 'PENDING',
          updatedAt: new Date(),
        },
      }),
      // Première soumission uniquement: ne réécrit pas la date lors d'une re-soumission.
      transaction.dossier.updateMany({
        where: { id: dossierId, tenantId: access.grant.tenantId, clientCompletedAt: null },
        data: { clientCompletedAt: new Date() },
      }),
    ]);
  } catch (error) {
    if (error instanceof DocumentStorageUnavailableError) {
      return NextResponse.json({ error: 'Coffre-fort documentaire indisponible' }, { status: 503 });
    }

    if (storageKey) {
      try {
        await deleteDocumentObject(storageKey);
      } catch (cleanupError) {
        logger.error('Échec du nettoyage du formulaire client', {
          documentId,
          error: cleanupError instanceof Error ? cleanupError.name : 'UnknownError',
        });
      }
    }

    logger.error('Échec de sauvegarde du formulaire client', {
      documentId,
      error: error instanceof Error ? error.name : 'UnknownError',
    });
    return NextResponse.json({ error: 'Impossible d’enregistrer le formulaire' }, { status: 500 });
  }

  void scanDocumentAsync({
    documentId,
    tenantId: access.grant.tenantId,
    mimeType: 'application/json',
    buffer,
  }).catch(error => {
    logger.error('Échec de l’analyse antivirus du formulaire client', {
      documentId,
      error: error instanceof Error ? error.name : 'UnknownError',
    });
  });

  // Declenchement de la facturation a l'usage.
  // Idempotent: billedAt est verifie en base — un dossier ne peut etre facture qu'une seule fois.
  // Fire-and-forget: on ne bloque pas la reponse client si Stripe est lent ou indisponible.
  void billDossierUsage(dossierId, access.grant.tenantId).catch(error => {
    logger.error('[Billing] Echec facturation dossier apres intake', {
      dossierId,
      tenantId: access.grant.tenantId,
      error: error instanceof Error ? error.message : 'UnknownError',
    });
  });

  return NextResponse.json({ success: true, documentId }, { status: 201 });
}
