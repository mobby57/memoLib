import { auth } from '@clerk/nextjs/server';
import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { generateInvitationToken } from '@/lib/invitations';
import { normalizeEmail } from '@/lib/email-validator';
import { sendEmail } from '@/lib/email/email-service';
import { CHECKLIST_TEMPLATES, getChecklistForType } from '@/lib/dossier/checklist-templates';
import { checkRateLimit } from '@/lib/rate-limit';
import { withTenantContextTransaction } from '@/lib/prisma';
import { logger } from '@/lib/logger';

const requestSchema = z.object({
  clientEmail: z.string().trim().email().max(254),
  typeDossier: z.string().trim().min(1).max(120),
  objet: z.string().trim().max(1000).optional(),
});

const allowedRoles = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE']);

// Libellés affichés dans l'email. Les clés doivent correspondre à CHECKLIST_TEMPLATES.
const DOSSIER_TYPE_LABELS: Record<string, string> = {
  OQTF: 'Recours contre une OQTF (avec délai)',
  OQTF_SANS_DELAI: 'Recours contre une OQTF sans délai',
  ASILE: "Demande d'asile",
  TITRE_SEJOUR: 'Titre de séjour',
  NATURALISATION: 'Naturalisation',
  REGROUPEMENT_FAMILIAL: 'Regroupement familial',
  VISA: 'Visa',
};

function isKnownDossierType(typeDossier: string): boolean {
  return Object.prototype.hasOwnProperty.call(CHECKLIST_TEMPLATES, typeDossier);
}

function buildInvitationEmail(typeLabel: string, inviteLink: string, expiresAt: Date) {
  const expiry = expiresAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  return {
    subject: 'Votre avocat vous invite à compléter votre dossier',
    html: `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; color: #1e293b; line-height: 1.6;">
  <p>Bonjour,</p>
  <p>Votre avocat a ouvert un dossier « ${typeLabel} » et vous invite à transmettre vos informations et vos pièces justificatives.</p>
  <p><a href="${inviteLink}" style="display: inline-block; background: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">Accéder à mon dossier</a></p>
  <p>Ce lien est personnel et expire le ${expiry}. Ne le transmettez à personne.</p>
  <p>Si vous n'attendiez pas ce message, ignorez-le.</p>
</body>
</html>`,
    text: `Bonjour,\n\nVotre avocat a ouvert un dossier « ${typeLabel} » et vous invite à transmettre vos informations et vos pièces justificatives.\n\nAccéder à mon dossier : ${inviteLink}\n\nCe lien est personnel et expire le ${expiry}. Ne le transmettez à personne.\n\nSi vous n'attendiez pas ce message, ignorez-le.`,
  };
}

export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }

  const rateLimit = await checkRateLimit(userId, 'auth');
  if (!rateLimit.success) {
    return NextResponse.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
  }

  const session = await getServerSessionCompat();
  if (
    !session?.user.tenantId ||
    !allowedRoles.has(session.user.role)
  ) {
    return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl && process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'URL de l’application non configurée' }, { status: 500 });
  }
  const baseUrl = new URL(appUrl || 'http://localhost:3000').origin;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corps JSON invalide' }, { status: 400 });
  }

  const parsedBody = requestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json({ error: 'Données d’invitation invalides' }, { status: 400 });
  }

  const typeDossier = parsedBody.data.typeDossier;
  if (!isKnownDossierType(typeDossier)) {
    return NextResponse.json({ error: 'Type de dossier inconnu' }, { status: 400 });
  }
  const typeLabel = DOSSIER_TYPE_LABELS[typeDossier] ?? typeDossier;
  const checklist = getChecklistForType(typeDossier);

  const email = normalizeEmail(parsedBody.data.clientEmail);
  const { plainToken, tokenHash } = generateInvitationToken();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const now = new Date();
  const tenantId = session.user.tenantId;
  const dossierId = randomUUID();
  const invitationId = randomUUID();

  try {
    // Transaction interactive : le dossier reçoit l'id du client réellement créé ou trouvé
    // par l'upsert, et non un id calculé avant la transaction (course entre deux invitations).
    await withTenantContextTransaction(tenantId, async transaction => {
      const client = await transaction.client.upsert({
        where: { tenantId_email: { tenantId, email } },
        update: {},
        create: {
          id: randomUUID(),
          email,
          firstName: 'En attente',
          lastName: 'En attente',
          tenantId,
          updatedAt: now,
        },
        select: { id: true },
      });
      await transaction.dossier.create({
        data: {
          id: dossierId,
          tenantId,
          clientId: client.id,
          responsableId: session.user.id,
          typeDossier,
          objet: parsedBody.data.objet || `Dossier ${typeLabel}`,
          numero: `DOS-${randomUUID().slice(0, 12)}`,
          statut: 'en_attente_client',
          checklistTotal: checklist.length,
          checklistReceived: 0,
          checklistComplete: false,
          updatedAt: now,
        },
      });
      await transaction.dossierChecklistItem.createMany({
        data: checklist.map((item, index) => ({
          id: randomUUID(),
          dossierId,
          tenantId,
          label: item.label,
          category: item.category,
          required: item.required,
          order: index,
          updatedAt: now,
        })),
      });
      await transaction.invitation.create({
        data: {
          id: invitationId,
          email,
          tenantId,
          dossierId,
          lawyerId: session.user.id,
          tokenHash,
          expiresAt,
        },
      });
    });
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      // Aucune contrainte métier n'interdit deux invitations : un P2002 signale une collision
      // d'unicité technique (client créé en parallèle, numéro ou jeton). On ne journalise ni
      // l'e-mail ni le jeton, seulement les champs concernés.
      const target = 'meta' in error ? (error.meta as { target?: unknown } | undefined)?.target : undefined;
      logger.warn('quick-invite: conflit d’unicité à la création du dossier', { code: 'P2002', target });
      return NextResponse.json(
        { error: 'La création du dossier a été interrompue par une opération simultanée. Réessayez.' },
        { status: 409 }
      );
    }
    throw error;
  }

  const inviteLink = `${baseUrl}/fr/invitation/${plainToken}`;

  // L'envoi a lieu après la transaction : un échec d'envoi ne doit pas annuler le dossier.
  // Le lien reste renvoyé pour que l'avocat puisse le transmettre lui-même.
  // Une exception à l'envoi (transporteur mal configuré, réseau) ne doit pas produire un 500 :
  // le dossier existe déjà et l'avocat perdrait le lien, puis recréerait un doublon.
  const message = buildInvitationEmail(typeLabel, inviteLink, expiresAt);
  let emailSent = false;
  try {
    const sendResult = await sendEmail({ to: email, ...message });
    emailSent = sendResult.success;
  } catch (error) {
    // On ne journalise pas l'objet d'erreur : un message de transporteur peut contenir l'adresse du client.
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    logger.warn('quick-invite: échec de l’envoi de l’e-mail d’invitation', { dossierId, invitationId, errorName });
  }

  return NextResponse.json({
    success: true,
    dossierId,
    invitationId,
    inviteLink,
    expiresAt,
    checklistItems: checklist.length,
    emailSent,
  });
}
