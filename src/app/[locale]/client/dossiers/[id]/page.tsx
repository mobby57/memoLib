import { redirect } from 'next/navigation';

// Ancien portail client retire : l'acces passe par le lien d'invitation (espace-client).
export default async function LegacyClientDossier({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/espace-client`);
}
