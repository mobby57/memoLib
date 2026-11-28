import { describe, expect, it } from 'vitest';
import { corpusSchema, syntheticCorpus } from '@/lib/ai/extraction-eval/corpus';
import { evaluateExtraction } from '@/lib/ai/extraction-eval/evaluate';
import simulatedPredictions from '../../../tests/fixtures/extraction-eval/simulated-predictions.json';

describe('évaluation de l’extraction', () => {
  it('mesure les sorties simulées sans inclure les sources dans le rapport', () => {
    const report = evaluateExtraction(syntheticCorpus, simulatedPredictions);
    expect(report.caseCount).toBe(3);
    expect(report.fields.notificationDate).toMatchObject({
      correct: 1,
      appropriateAbstentions: 2,
      precision: { numerator: 1, denominator: 1, value: 1 },
      recall: { numerator: 1, denominator: 1, value: 1 },
      smallSample: true,
    });
    expect(JSON.stringify(report)).not.toContain('Personne Alpha');
    expect(report.modelVersion).toBe('simulation-not-a-model');
  });

  it('compte erreurs, omissions, inventions et références non justifiées', () => {
    const predictions = structuredClone(simulatedPredictions);
    predictions.predictions[0].fields.name = { value: 'Personne Beta', evidence: 'Nom : Personne Beta' };
    predictions.predictions[1].fields.name = null;
    predictions.predictions[2].fields.name = { value: 'Personne Gamma', evidence: 'Personne Gamma' };
    const report = evaluateExtraction(syntheticCorpus, predictions);
    expect(report.fields.name).toMatchObject({
      correct: 0,
      incorrect: 1,
      omitted: 1,
      invented: 1,
      missedAbstentions: 1,
      unsupportedEvidence: 2,
      precision: { numerator: 0, denominator: 2, value: 0 },
      recall: { numerator: 0, denominator: 2, value: 0 },
    });
  });

  it('signale les métriques sans dénominateur au lieu de déclarer un succès', () => {
    const predictions = structuredClone(simulatedPredictions);
    for (const item of predictions.predictions) item.fields.notificationDate = null;
    const field = evaluateExtraction(syntheticCorpus, predictions).fields.notificationDate;
    expect(field.precision).toEqual({ numerator: 0, denominator: 0, value: null });
    expect(field.omitted).toBe(1);
  });

  it('rejette prédictions incomplètes, dupliquées et formats invalides', () => {
    const predictions = structuredClone(simulatedPredictions);
    predictions.predictions.pop();
    expect(() => evaluateExtraction(syntheticCorpus, predictions)).toThrow();
    predictions.predictions.push(predictions.predictions[0]);
    expect(() => evaluateExtraction(syntheticCorpus, predictions)).toThrow();
    expect(() => evaluateExtraction(syntheticCorpus, { ...simulatedPredictions, split: 'unknown' })).toThrow();
    expect(() => evaluateExtraction(syntheticCorpus, { ...simulatedPredictions, corpusVersion: 'wrong' })).toThrow();
  });

  it('rejette les annotations non justifiées et les identifiants dupliqués', () => {
    const corpus = structuredClone(syntheticCorpus);
    const annotation = corpus.cases[0].expected.name;
    if (annotation.status !== 'present') throw new Error('Cas de test invalide');
    annotation.evidence = 'texte absent';
    expect(corpusSchema.safeParse(corpus).success).toBe(false);
    corpus.cases[1].id = corpus.cases[0].id;
    expect(corpusSchema.safeParse(corpus).success).toBe(false);
  });
});
