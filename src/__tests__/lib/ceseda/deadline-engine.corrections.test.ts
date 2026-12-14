import { describe, it, expect } from 'vitest';
import {
  applyDuration,
  computeDeadlines,
  getUrgentDeadlines,
  findMissingTriggers,
} from '../../../lib/ceseda/engine/deadline-engine';
import type { LegalPack } from '../../../lib/ceseda/types';

const pack: LegalPack = {
  id: 'test.pack',
  label: 'Test',
  article: 'X',
  category: 'eloignement',
  description: '',
  deadlines: [
    { id: 'r48', label: 'Recours 48h', duration: { hours: 48 }, trigger: 'dateNotification', type: 'recours', criticality: 'critical' },
    { id: 'aud', label: 'Audience', duration: { days: 3 }, trigger: 'dateAudience', type: 'audience' },
  ],
  documents: [],
  intakeQuestions: [],
  riskPatterns: [],
};

describe('deadline-engine corrections', () => {
  it('applique une duree en heures', () => {
    const base = new Date('2026-03-10T14:30:00Z');
    expect(applyDuration(base, { hours: 48 }).toISOString()).toBe('2026-03-12T14:30:00.000Z');
  });

  it('garde une echeance depassee dans les urgences', () => {
    const now = new Date('2026-03-10T10:00:00Z');
    const deadlines = computeDeadlines(pack, { dateNotification: new Date('2026-03-01T10:00:00Z') }, now);
    const r48 = deadlines.find((d) => d.id === 'r48')!;
    expect(r48.overdue).toBe(true);
    expect(r48.daysRemaining).toBeLessThan(0);
    expect(getUrgentDeadlines(deadlines).map((d) => d.id)).toContain('r48');
  });

  it('donne les heures restantes', () => {
    const now = new Date('2026-03-12T09:00:00Z');
    const [r48] = computeDeadlines(pack, { dateNotification: new Date('2026-03-10T10:00:00Z') }, now);
    expect(r48.hoursRemaining).toBe(1);
    expect(r48.overdue).toBe(false);
  });

  it('signale les dates de declenchement manquantes', () => {
    const missing = findMissingTriggers(pack, { dateNotification: new Date() });
    expect(missing.map((r) => r.id)).toEqual(['aud']);
  });
});