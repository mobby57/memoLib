// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { create, updateMany } = vi.hoisted(() => ({
  create: vi.fn(async ({ data }: any) => ({ id: 'dl-1', ...data })),
  updateMany: vi.fn(async (_args: any) => ({ count: 1 })),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { legalDeadline: { create }, dossier: { updateMany } },
}));

import { createAutoDeadline } from '@/lib/services/deadline-auto.service';
import { addMonths } from '@/lib/cesda/deadlineEngine';

const base = { dossierId: 'd-1', tenantId: 't-1', clientId: 'c-1', createdBy: 'u-1' };

describe('addMonths', () => {
  it('borne au dernier jour du mois (31 dec + 2 mois = 28 fevr)', () => {
    const r = addMonths(new Date(2025, 11, 31, 12), 2);
    expect([r.getFullYear(), r.getMonth(), r.getDate()]).toEqual([2026, 1, 28]);
  });
  it('gere les annees bissextiles (31 janv 2028 + 1 mois = 29 fevr)', () => {
    const r = addMonths(new Date(2028, 0, 31, 12), 1);
    expect([r.getFullYear(), r.getMonth(), r.getDate()]).toEqual([2028, 1, 29]);
  });
  it('ne change pas un jour ordinaire (15 mars + 2 mois = 15 mai)', () => {
    const r = addMonths(new Date(2026, 2, 15, 12), 2);
    expect([r.getMonth(), r.getDate()]).toEqual([4, 15]);
  });
});

describe('createAutoDeadline', () => {
  beforeEach(() => {
    create.mockClear();
    updateMany.mockClear();
  });

  it('ne cree rien sans date de notification', async () => {
    const r = await createAutoDeadline({ ...base, typeDossier: 'RECOURS_OQTF', oqtfType: 'sans_delai' });
    expect(r).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('RECOURS_OQTF sans delai : echeance a 48h', async () => {
    const notif = new Date('2026-03-10T10:00:00Z');
    await createAutoDeadline({ ...base, typeDossier: 'RECOURS_OQTF', oqtfType: 'sans_delai', notificationDate: notif });
    const due: Date = create.mock.calls[0][0].data.dueDate;
    expect(due.getTime() - notif.getTime()).toBe(48 * 3600 * 1000);
  });

  it('RECOURS_OQTF avec delai : echeance a 30 jours', async () => {
    const notif = new Date('2026-03-10T10:00:00Z');
    await createAutoDeadline({ ...base, typeDossier: 'RECOURS_OQTF', oqtfType: '30_jours', notificationDate: notif });
    const due: Date = create.mock.calls[0][0].data.dueDate;
    expect(Math.round((due.getTime() - notif.getTime()) / 86_400_000)).toBe(30);
  });

  it('n ecrase pas une dateEcheance existante et filtre par cabinet', async () => {
    await createAutoDeadline({ ...base, typeDossier: 'OQTF', notificationDate: new Date('2026-03-10T10:00:00Z') });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'd-1', tenantId: 't-1', dateEcheance: null } })
    );
  });
});

describe('createAutoDeadline : champs requis par le schema Prisma', () => {
  it('fournit id et updatedAt (pas de valeur par defaut dans le schema)', async () => {
    create.mockClear();
    await createAutoDeadline({ ...base, typeDossier: 'OQTF', notificationDate: new Date('2026-03-10T10:00:00Z') });
    const data = create.mock.calls[0][0].data;
    expect(typeof data.id).toBe('string');
    expect(data.id.length).toBeGreaterThan(10);
    expect(data.updatedAt).toBeInstanceOf(Date);
  });
});