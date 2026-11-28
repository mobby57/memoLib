'use client';

import { useState } from 'react';

const examples = [
  {
    id: 'complete',
    title: 'Informations explicites',
    source: 'Nom : Personne Alpha. Document : convocation. Date de notification : 2026-03-12.',
    facts: [
      { label: 'Nom', value: 'Personne Alpha', evidence: 'Nom : Personne Alpha' },
      { label: 'Type de document', value: 'convocation', evidence: 'Document : convocation' },
      { label: 'Date de notification', value: '2026-03-12', evidence: 'Date de notification : 2026-03-12' },
    ],
  },
  {
    id: 'ambiguous',
    title: 'Date ambiguë',
    source: 'Document : courrier. Date de notification : 03/04/2026, format non précisé.',
    facts: [
      { label: 'Nom', value: 'Non renseigné — à vérifier', evidence: null },
      { label: 'Type de document', value: 'courrier', evidence: 'Document : courrier' },
      { label: 'Date de notification', value: 'Format ambigu — à vérifier', evidence: null },
    ],
  },
];

export function ExtractionSandbox() {
  const [example, setExample] = useState(examples[0]);
  const [reviewed, setReviewed] = useState(false);

  return (
    <section className="mx-auto max-w-4xl space-y-6 p-6">
      <header>
        <h1 className="text-3xl font-semibold">Extraction : sandbox fictif</h1>
        <p className="mt-3 rounded-lg bg-amber-50 p-4 text-amber-900">
          Résultats préremplis : aucune IA ni OCR ne sont exécutés. Aucun document réel,
          enregistrement ou envoi n’est possible ici. Cette simulation ne mesure pas la fiabilité
          d’un modèle et ne constitue ni un avis ni une preuve juridique.
        </p>
      </header>

      <div aria-label="Choisir un exemple" className="flex flex-wrap gap-3">
        {examples.map(item => (
          <button
            key={item.id}
            type="button"
            aria-pressed={example.id === item.id}
            className="rounded border border-indigo-600 px-4 py-2 aria-pressed:bg-indigo-700 aria-pressed:text-white"
            onClick={() => {
              setExample(item);
              setReviewed(false);
            }}
          >
            {item.title}
          </button>
        ))}
      </div>

      <div className="rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Source fictive</h2>
        <p className="mt-2">{example.source}</p>
      </div>

      <div className="rounded-lg border p-4">
        <h2 className="text-lg font-semibold">Brouillon simulé à vérifier</h2>
        <dl className="mt-3 space-y-4">
          {example.facts.map(fact => (
            <div key={fact.label}>
              <dt className="font-medium">{fact.label}</dt>
              <dd>{fact.value}</dd>
              <dd className="text-sm text-gray-600">
                {fact.evidence ? `Extrait source : ${fact.evidence}` : 'Aucune source fiable disponible'}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4">Aucune échéance juridique n’est calculée.</p>
      </div>

      <div>
        <button
          type="button"
          className="rounded bg-indigo-700 px-4 py-2 text-white"
          onClick={() => setReviewed(true)}
        >
          Simuler une relecture
        </button>
        {reviewed && (
          <p role="status" className="mt-3">
            Relecture simulée uniquement : rien n’a été validé, enregistré ou transmis.
          </p>
        )}
      </div>
    </section>
  );
}
