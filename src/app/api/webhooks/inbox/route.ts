import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { getSystemPrisma } from '@/lib/prisma';

// Tache systeme sans contexte tenant : client BYPASSRLS (SYSTEM_DATABASE_URL).
const prisma = getSystemPrisma();

/** Comparaison a temps constant (evite de deduire le secret par mesure du temps de reponse). */
function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Texte venant d'un e-mail : non fiable. Caracteres de controle retires, longueur limitee. */
function sanitizeNote(value: string): string {
  return String(value).replace(/[\u0000-\u001F\u007F]/g, ' ').slice(0, 150);
}

/**
 * POST /api/webhooks/inbox
 * Recoit les emails envoyes a [dossier]@inbox.memolib.space
 * Classe automatiquement la piece et met a jour la checklist
 */
export async function POST(req: NextRequest) {
  const secret = req.headers.get('x-webhook-secret');
  const expected = process.env.INBOX_WEBHOOK_SECRET;
  if (!expected || !secret || !safeEqual(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { to, from, subject, attachments, body } = await req.json();

  // Find dossier by inbox email
  const dossier = await prisma.dossier.findFirst({
    where: { inboxEmail: to },
    include: { checklistItems: true },
  });

  if (!dossier) {
    return NextResponse.json({ error: 'Dossier non trouve pour cet email' }, { status: 404 });
  }

  // Try to match attachment/subject to a checklist item
  const matchedItem = matchDocumentToChecklist(subject, attachments, dossier.checklistItems);

  if (matchedItem) {
    // Proposition seulement : le texte d'un e-mail (objet, noms de pieces jointes) ne prouve pas la reception
    // d'une piece. Le statut et la progression ne changent pas ; l'avocat confirme apres avoir vu le fichier.
    await prisma.dossierChecklistItem.updateMany({
      where: { id: matchedItem.id, dossierId: dossier.id },
      data: {
        receivedVia: 'email',
        notes: sanitizeNote(`A verifier : mail de ${from} - ${subject}`),
      },
    });

    return NextResponse.json({
      success: true,
      matched: null,
      suggestion: matchedItem.label,
      message: `Piece suggeree : ${matchedItem.label}. A confirmer par l'avocat.`,
    });
  }

  return NextResponse.json({
    success: true,
    matched: null,
    message: 'Email recu mais aucune piece identifiee automatiquement. A classer manuellement.',
  });
}

/**
 * Tente de matcher un document recu avec un item de la checklist
 */
function matchDocumentToChecklist(subject: string, attachments: any[], items: any[]): any | null {
  const text = (subject || '').toLowerCase();
  const attachNames = (attachments || []).map((a: any) => (a.name || '').toLowerCase()).join(' ');
  const combined = `${text} ${attachNames}`;

  const keywords: Record<string, string[]> = {
    'passeport': ['passeport', 'passport', 'identite', 'id card'],
    'domicile': ['domicile', 'edf', 'electricite', 'quittance', 'loyer', 'hebergement'],
    'paie': ['paie', 'salaire', 'bulletin', 'fiche de paie'],
    'travail': ['contrat', 'travail', 'employeur', 'attestation employeur', 'cdi', 'cdd'],
    'imposition': ['imposition', 'impot', 'avis', 'fiscal'],
    'scolarite': ['scolarite', 'ecole', 'college', 'lycee', 'inscription'],
    'medical': ['medical', 'medecin', 'certificat medical', 'sante'],
    'naissance': ['naissance', 'acte de naissance', 'birth'],
    'mariage': ['mariage', 'acte de mariage'],
    'photo': ['photo', 'identite', 'portrait'],
    'oqtf': ['oqtf', 'obligation', 'quitter'],
    'recit': ['recit', 'vie', 'histoire', 'persecution'],
    'timbre': ['timbre', 'fiscal'],
    'assurance': ['assurance', 'maladie', 'securite sociale', 'cpam'],
    'casier': ['casier', 'judiciaire', 'criminal'],
    'diplome': ['diplome', 'b1', 'francais', 'delf', 'tcf'],
  };

  // Find missing items and try to match
  const missingItems = items.filter((i: any) => i.status === 'missing');

  for (const item of missingItems) {
    const itemLabel = item.label.toLowerCase();
    for (const [, kws] of Object.entries(keywords)) {
      if (kws.some(kw => itemLabel.includes(kw)) && kws.some(kw => combined.includes(kw))) {
        return item;
      }
    }
  }

  return null;
}


