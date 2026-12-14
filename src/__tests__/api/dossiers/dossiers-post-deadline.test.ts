// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => {
  const prisma = {
    client: {
      findFirst: vi.fn(async () => ({ id: 'c1' })),
      create: vi.fn(async ({ data }: any) => ({ ...data })),
    },
    dossier: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: any) => ({ ...data })),
    },
  };
  return {
    prisma,
    createAutoDeadline: vi.fn(),
    loggerError: vi.fn(),
  };
});

vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: vi.fn(async () => ({ user: { id: 'u1', tenantId: 't1' } })),
}));
vi.mock('@/lib/prisma', () => ({ default: m.prisma, prisma: m.prisma }));
vi.mock('@/lib/cache', () => ({
  cacheThrough: vi.fn(),
  cacheDelete: vi.fn(async () => undefined),
  cacheInvalidatePattern: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/deadline-auto.service', () => ({ createAutoDeadline: m.createAutoDeadline }));
vi.mock('@/lib/logger', () => ({ logger: { error: m.loggerError, warn: vi.fn(), info: vi.fn() } }));

import { POST } from '@/app/api/dossiers/route';

function post(body: unknown) {
  return new NextRequest('http://localhost/api/dossiers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/dossiers : echeances', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.createAutoDeadline.mockResolvedValue({ id: 'dl1', dueDate: new Date('2026-03-12T00:00:00Z') });
  });

  it('transmet le type et la date de notification OQTF du wizard', async () => {
    const res = await POST(post({
      typeDossier: 'RECOURS_OQTF',
      objetDemande: 'Recours OQTF',
      email: 'client@example.com',
      metadata: { oqtf: { type: 'sans_delai', dateNotification: '2026-03-10' } },
    }));
    expect(res.status).toBe(200);
    const args = m.createAutoDeadline.mock.calls[0][0];
    expect(args).toMatchObject({ tenantId: 't1', typeDossier: 'RECOURS_OQTF', oqtfType: 'sans_delai', createdBy: 'u1' });
    expect(args.notificationDate).toBeInstanceOf(Date);
    expect(args.notificationDate.toISOString()).toBe('2026-03-10T00:00:00.000Z');
    const json = await res.json();
    expect(json.autoDeadline).toMatchObject({ id: 'dl1' });
    expect(json.autoDeadlineError).toBe(false);
  });

  it('enregistre la dateEcheance saisie et ne fournit pas de date de notification', async () => {
    await POST(post({
      clientName: 'Dupont',
      typeDossier: 'OQTF',
      objet: 'Recours',
      email: 'client@example.com',
      dateEcheance: '2026-04-01',
    }));
    const data = m.prisma.dossier.create.mock.calls[0][0].data;
    expect(data.dateEcheance).toBeInstanceOf(Date);
    expect(data.dateEcheance.toISOString()).toBe('2026-04-01T00:00:00.000Z');
    expect(m.createAutoDeadline.mock.calls[0][0].notificationDate).toBeUndefined();
  });

  it('ignore une dateEcheance invalide', async () => {
    await POST(post({ clientName: 'Dupont', typeDossier: 'OQTF', objet: 'Recours', email: 'c@example.com', dateEcheance: 'pas-une-date' }));
    expect(m.prisma.dossier.create.mock.calls[0][0].data.dateEcheance).toBeNull();
  });

  it('cree le dossier meme si le calcul de l echeance echoue, et le signale', async () => {
    m.createAutoDeadline.mockRejectedValueOnce(new Error('boom'));
    const res = await POST(post({ typeDossier: 'RECOURS_OQTF', objetDemande: 'Recours', email: 'client@example.com' }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.autoDeadlineError).toBe(true);
    expect(json.autoDeadline).toBeNull();
    expect(m.loggerError).toHaveBeenCalledWith('Erreur creation echeance automatique', expect.any(Error), expect.objectContaining({ route: '/api/dossiers' }));
  });
});