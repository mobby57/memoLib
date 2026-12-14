import { redirect } from 'next/navigation';

// Ancien portail client retire : un client ne cree plus de dossier lui-meme (dossier jamais facture).
// L'acces passe par le lien d'invitation envoye par le cabinet (espace-client).
export default async function LegacyClientNewDossierForm({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/espace-client`);
}
