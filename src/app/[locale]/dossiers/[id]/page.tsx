'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, User, FileText } from 'lucide-react';
import { InviteClientModal } from '@/components/dossiers/InviteClientModal';
import { DossierPdfPackButton } from '@/components/dossiers/DossierPdfPackButton';

type Dossier = {
  id: string;
  typeDossier: string;
  objet: string | null;
  statut: string;
  numero: string;
  createdAt: string;
  clientNom: string | null;
  clientPrenom: string | null;
  recitClient: string | null;
  checklistComplete?: boolean | null;
  documents: Array<{ id: string; originalName: string; category: string | null; antivirusStatus: string | null }>;
};

export default function DossierDetailPage() {
  const params = useParams();
  const router = useRouter();
  const [dossier, setDossier] = useState<Dossier | null>(null);
  const [inviting, setInviting] = useState(false);
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchDossier = async () => {
      try {
        const res = await fetch(`/api/dossiers/${params.id}`);
        if (!res.ok) throw new Error('Dossier introuvable');
        const data = await res.json();
        if (!data.dossier) throw new Error('Dossier introuvable');
        setDossier(data.dossier);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Dossier introuvable');
      } finally {
        setLoading(false);
      }
    };
    if (typeof params.id === 'string') fetchDossier();
  }, [params.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="animate-spin w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full"></div>
      </div>
    );
  }

  if (error || !dossier) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
        <div className="bg-red-50 border border-red-200 rounded-xl p-8 text-center max-w-md">
          <p className="text-red-700 font-medium mb-4">{error || 'Dossier introuvable'}</p>
          <button onClick={() => router.push('/fr/dossiers')} className="px-4 py-2 bg-slate-900 text-white rounded-lg">
            Retour aux dossiers
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="max-w-4xl mx-auto">
        <button
          onClick={() => router.push('/fr/dossiers')}
          className="flex items-center gap-2 text-slate-600 hover:text-slate-900 mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Retour aux dossiers
        </button>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold text-slate-900 mb-1">
                {dossier?.typeDossier || 'Dossier'}
              </h1>
              <p className="text-slate-500">{dossier?.objet || 'Sans objet'}</p>
            </div>
            <span className="px-3 py-1 bg-blue-100 text-blue-800 text-sm font-medium rounded-full">
              {dossier?.statut || 'En cours'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <div className="bg-slate-50 rounded-xl p-4">
              <span className="text-xs text-slate-500 uppercase tracking-wider block mb-1">Numéro</span>
              <p className="font-medium text-slate-900">{dossier?.numero || 'N/A'}</p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <span className="text-xs text-slate-500 uppercase tracking-wider block mb-1">Créé le</span>
              <p className="font-medium text-slate-900">
                {dossier?.createdAt ? new Date(dossier.createdAt).toLocaleDateString('fr-FR') : 'N/A'}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <span className="text-xs text-slate-500 uppercase tracking-wider block mb-1">Client</span>
              <p className="font-medium text-slate-900">
                {dossier?.clientNom ? `${dossier.clientNom} ${dossier.clientPrenom || ''}` : 'En attente'}
              </p>
            </div>
          </div>

          {dossier?.recitClient && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-5 mb-6">
              <h3 className="text-sm font-bold text-blue-900 mb-2 flex items-center gap-2">
                <User className="w-4 h-4" /> Informations transmises par le client
              </h3>
              <p className="text-sm text-slate-700 italic">"{dossier.recitClient}"</p>
            </div>
          )}

          <div className="border-t border-slate-200 pt-6">
            <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
              <FileText className="w-5 h-5" /> Documents
            </h2>
            {dossier.documents.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun document pour le moment.</p>
            ) : (
              <ul className="space-y-2">
                {dossier.documents.map(document => (
                  <li key={document.id} className="text-sm flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={`Inclure ${document.originalName} dans le PDF unique`}
                      checked={selectedDocs.includes(document.id)}
                      onChange={e =>
                        setSelectedDocs(prev =>
                          e.target.checked ? [...prev, document.id] : prev.filter(id => id !== document.id)
                        )
                      }
                    />
                    <span>
                    <a className="text-blue-700 underline" href={`/api/documents/download/${encodeURIComponent(document.id)}`}>
                      {document.originalName}
                    </a>
                    {document.category === 'client-intake' && ' — informations client à vérifier'}
                    {document.antivirusStatus && ` (${document.antivirusStatus})`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <DossierPdfPackButton
            dossierId={dossier.id}
            dossierNumero={dossier.numero}
            complete={dossier.checklistComplete === true}
            documentCount={dossier.documents.length}
            selectedIds={selectedDocs}
          />
          <button onClick={() => setInviting(true)} className="mt-6 px-4 py-2 bg-blue-600 text-white rounded-lg">
            Inviter le client
          </button>
        </div>
      </div>
      {inviting && <InviteClientModal dossierId={dossier.id} onClose={() => setInviting(false)} />}
    </div>
  );
}
