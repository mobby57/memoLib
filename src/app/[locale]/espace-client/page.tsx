/**
 * Page d'accueil du portail client. Aucune donnee : l'acces a un dossier se fait uniquement par le lien
 * d'invitation recu par e-mail (/[locale]/invitation/[token]), puis /[locale]/espace-client/[dossierId],
 * qui verifie un AccessGrant actif. Les anciennes pages /[locale]/client/* redirigent ici.
 */
export default function ClientPortalHome() {
  return (
    <div className="flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl shadow-sm p-8 text-center">
        <h1 className="text-xl font-semibold text-slate-800 mb-3">Accéder à votre dossier</h1>
        <p className="text-slate-600 mb-4">
          Votre cabinet vous a envoyé un lien d&apos;invitation par e-mail. Ouvrez ce lien pour accéder à votre
          dossier, compléter vos informations et déposer vos documents.
        </p>
        <p className="text-sm text-slate-500">
          Lien expiré ou introuvable ? Demandez à votre avocat de vous envoyer une nouvelle invitation.
        </p>
      </div>
    </div>
  );
}
