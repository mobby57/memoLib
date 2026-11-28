import { z } from 'zod';
import { corpusSchema, fieldNames } from './corpus';

export class EvaluationInputError extends Error {}

type FieldMetrics = {
  correct: number;
  incorrect: number;
  invented: number;
  omitted: number;
  appropriateAbstentions: number;
  missedAbstentions: number;
  unsupportedEvidence: number;
  precision: { numerator: number; denominator: number; value: number | null };
  recall: { numerator: number; denominator: number; value: number | null };
  smallSample: boolean;
};

const valueSchema = z.object({
  value: z.string().min(1),
  evidence: z.string().min(1),
}).strict().nullable();

export const predictionsSchema = z.object({
  corpusVersion: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  modelVersion: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  promptVersion: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  split: z.enum(['development', 'evaluation']),
  predictions: z.array(z.object({
    id: z.string().regex(/^[a-zA-Z0-9._-]+$/),
    fields: z.object({
      name: valueSchema,
      documentType: valueSchema,
      notificationDate: valueSchema,
    }).strict(),
  }).strict()).min(1),
}).strict();

export function evaluateExtraction(corpusInput: unknown, predictionsInput: unknown) {
  const corpus = corpusSchema.parse(corpusInput);
  const input = predictionsSchema.parse(predictionsInput);
  if (input.corpusVersion !== corpus.version) throw new EvaluationInputError('Version du corpus incompatible');

  const cases = corpus.cases.filter(item => item.split === input.split);
  if (!cases.length) throw new EvaluationInputError('Aucun cas pour ce jeu');
  const predictions = new Map(input.predictions.map(item => [item.id, item]));
  if (predictions.size !== input.predictions.length ||
      predictions.size !== cases.length ||
      cases.some(item => !predictions.has(item.id))) {
    throw new EvaluationInputError('Les prédictions doivent couvrir exactement les cas du jeu');
  }

  const fields = {} as Record<(typeof fieldNames)[number], FieldMetrics>;
  for (const field of fieldNames) {
    let correct = 0;
    let incorrect = 0;
    let invented = 0;
    let omitted = 0;
    let appropriateAbstentions = 0;
    let unsupportedEvidence = 0;

    for (const item of cases) {
      const expected = item.expected[field];
      const predicted = predictions.get(item.id)!.fields[field];
      if (!predicted) {
        if (expected.status === 'present') omitted++;
        else appropriateAbstentions++;
        continue;
      }
      const evidenceValid = item.source.includes(predicted.evidence) &&
        predicted.evidence.includes(predicted.value);
      if (!evidenceValid) unsupportedEvidence++;
      if (expected.status === 'abstain') invented++;
      else if (evidenceValid && predicted.value === expected.value) correct++;
      else incorrect++;
    }
    const predictedCount = correct + incorrect + invented;
    const expectedCount = correct + incorrect + omitted;
    fields[field] = {
      correct,
      incorrect,
      invented,
      omitted,
      appropriateAbstentions,
      missedAbstentions: invented,
      unsupportedEvidence,
      precision: { numerator: correct, denominator: predictedCount, value: predictedCount ? correct / predictedCount : null },
      recall: { numerator: correct, denominator: expectedCount, value: expectedCount ? correct / expectedCount : null },
      smallSample: cases.length < 30,
    };
  }
  return {
    corpusVersion: corpus.version,
    modelVersion: input.modelVersion,
    promptVersion: input.promptVersion,
    split: input.split,
    caseCount: cases.length,
    fields,
  };
}
