import { redirect } from 'next/navigation';

// Ancienne page client retiree : l'acces passe par le lien d'invitation (espace-client).
export default async function LegacyClientInvoices({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  redirect(`/${locale}/espace-client`);
}
