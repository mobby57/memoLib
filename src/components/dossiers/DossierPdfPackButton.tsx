'use client';

import { useState } from 'react';
import { FileDown, Loader2, Printer } from 'lucide-react';

interface Props {
  dossierId: string;
  dossierNumero: string;
  /** true quand toutes les pieces obligatoires sont recues. */
  complete: boolean;
  documentCount: number;
  /** Documents coches ; vide = tous les documents du dossier. */
  selectedIds?: string[];
}

/**
 * Un clic : un seul PDF (page de garde + tous les documents disponibles) pret a
 * imprimer ou a envoyer. Disponible meme si le dossier est incomplet, apres confirmation.
 */
export function DossierPdfPackButton({ dossierId, dossierNumero, complete, documentCount, selectedIds = [] }: Props) {
  const [busy, setBusy] = useState<'download' | 'print' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generate = async (): Promise<Blob | null> => {
    if (
      !complete &&
      !window.confirm(
        'Ce dossier est incomplet : des pieces obligatoires manquent. Le PDF les listera sur la page de garde. Continuer ?'
      )
    ) {
      return null;
    }
    const query = selectedIds.length > 0 ? `?documentIds=${selectedIds.map(encodeURIComponent).join(",")}` : "";
    const res = await fetch(`/api/dossiers/${encodeURIComponent(dossierId)}/dossier-pdf${query}`);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || 'Generation impossible');
    }
    const excluded = Number(res.headers.get('x-pack-excluded') || 0);
    const included = Number(res.headers.get('x-pack-included') || 0);
    setMessage(
      `${included} document(s) rassemble(s)` +
        (excluded > 0 ? `, ${excluded} exclu(s) (voir la page de garde)` : '')
    );
    return res.blob();
  };

  const run = async (mode: 'download' | 'print') => {
    setBusy(mode);
    setError(null);
    setMessage(null);
    try {
      const blob = await generate();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      if (mode === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = `Dossier_${dossierNumero.replace(/[^\w.-]/g, '_')}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } else {
        const w = window.open(url, '_blank');
        if (w) w.addEventListener('load', () => w.print());
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Generation impossible');
    } finally {
      setBusy(null);
    }
  };

  const disabled = busy !== null || documentCount === 0;

  return (
    <div className="mt-6 border-t border-slate-200 pt-6">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => run('download')}
          disabled={disabled}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg disabled:opacity-50"
        >
          {busy === 'download' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
          {selectedIds.length > 0 ? `PDF des ${selectedIds.length} document(s) coches` : 'PDF unique du dossier'}
        </button>
        <button
          onClick={() => run('print')}
          disabled={disabled}
          className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 text-slate-800 rounded-lg disabled:opacity-50"
        >
          {busy === 'print' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
          Imprimer
        </button>
        <span
          className={`text-xs font-medium px-2 py-1 rounded-full ${
            complete ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'
          }`}
        >
          {complete ? 'Dossier complet' : 'Dossier incomplet'}
        </span>
      </div>
      {message && <p className="text-sm text-slate-600 mt-2">{message}</p>}
      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}
    </div>
  );
}
