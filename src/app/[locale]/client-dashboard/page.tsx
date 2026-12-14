import { redirect } from 'next/navigation';

// Ancien tableau de bord client retire : l'acces passe par le lien d'invitation (espace-client).
export default async function LegacyClientDashboard({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/espace-client`);
}
