import { readFileSync } from 'node:fs';
import { ZodError } from 'zod';
import { syntheticCorpus } from '../src/lib/ai/extraction-eval/corpus';
import { evaluateExtraction, EvaluationInputError } from '../src/lib/ai/extraction-eval/evaluate';

const filename = process.argv[2];
if (!filename) {
  console.error('Usage: npm run eval:extraction -- <fichier-predictions.json>');
  process.exitCode = 1;
} else {
  try {
    const input: unknown = JSON.parse(readFileSync(filename, 'utf8'));
    console.log(JSON.stringify(evaluateExtraction(syntheticCorpus, input), null, 2));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof ZodError || error instanceof EvaluationInputError) {
      console.error('Évaluation impossible : JSON ou données invalides.');
      process.exitCode = 1;
    } else if (error instanceof Error && 'code' in error &&
      typeof error.code === 'string' && ['ENOENT', 'EACCES', 'EISDIR'].includes(error.code)) {
      console.error('Évaluation impossible : fichier inaccessible.');
      process.exitCode = 1;
    } else {
      throw error;
    }
  }
}
