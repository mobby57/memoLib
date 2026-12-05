import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sessionMock = vi.fn();
vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: () => sessionMock(),
}));

const prismaMock = {
  proof: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  delai: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  dossier: { findFirst: vi.fn() },
  client: { findFirst: vi.fn() },
  user: { findFirst: vi.fn() },
  calendarEvent: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
  evenement: { create: vi.fn() },
  $transaction: vi.fn(),
};
vi.mock('@/lib/prisma', () => ({ default: prismaMock, prisma: prismaMock }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/notifications', () => ({ NotificationService: {} }));

const lawyerA = { user: { id: 'user-a', tenantId: 'tenant-a', role: 'AVOCAT' } };
const clientA = { user: { id: 'client-a', tenantId: 'tenant-a', role: 'CLIENT' } };

const req = (url: string, init?: RequestInit) => new NextRequest(`http://localhost${url}`, init as never);
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.mockResolvedValue(null);
  prismaMock.proof.findMany.mockResolvedValue([]);
  prismaMock.proof.count.mockResolvedValue(0);
  prismaMock.delai.findMany.mockResolvedValue([]);
  prismaMock.calendarEvent.findMany.mockResolvedValue([]);
});

describe('proofs : isolation entre cabinets', async () => {
  const route = await import('@/app/api/proofs/route');

  it('refuse sans session (401)', async () => {
    const res = await route.GET(req('/api/proofs?tenantId=tenant-b'));
    expect(res.status).toBe(401);
    expect(prismaMock.proof.findMany).not.toHaveBeenCalled();
  });

  it('refuse le role CLIENT (403)', async () => {
    sessionMock.mockResolvedValue(clientA);
    const res = await route.GET(req('/api/proofs'));
    expect(res.status).toBe(403);
  });

  it('ignore un tenantId force dans la requete', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    await route.GET(req('/api/proofs?tenantId=tenant-b'));
    expect(prismaMock.proof.findMany.mock.calls[0][0].where.tenantId).toBe('tenant-a');
  });

  it('PATCH ne modifie pas la preuve d un autre cabinet', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.proof.findFirst.mockResolvedValue(null);
    const res = await route.PATCH(req('/api/proofs', json({ proofId: 'p-b', status: 'VALIDATED' }, 'PATCH')));
    expect(res.status).toBe(404);
    expect(prismaMock.proof.findFirst.mock.calls[0][0].where).toEqual({ id: 'p-b', tenantId: 'tenant-a' });
    expect(prismaMock.proof.update).not.toHaveBeenCalled();
  });

  it('POST utilise le cabinet et l auteur de la session', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.proof.findFirst.mockResolvedValue(null);
    prismaMock.proof.create.mockResolvedValue({ id: 'new' });
    await route.POST(
      req('/api/proofs', json({ tenantId: 'tenant-b', capturedBy: 'intrus', type: 'DOC', title: 't', proofDate: '2026-01-01' }))
    );
    const data = prismaMock.proof.create.mock.calls[0][0].data;
    expect(data.tenantId).toBe('tenant-a');
    expect(data.capturedBy).toBe('user-a');
  });

  it('POST refuse un dossier d un autre cabinet', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.dossier.findFirst.mockResolvedValue(null);
    const res = await route.POST(
      req('/api/proofs', json({ type: 'DOC', title: 't', proofDate: '2026-01-01', dossierId: 'dossier-b' }))
    );
    expect(res.status).toBe(404);
    expect(prismaMock.proof.create).not.toHaveBeenCalled();
  });
});

describe('delais : route retiree', async () => {
  const route = await import('@/app/api/delais/route');

  it('repond 410 et indique la route de remplacement, sans toucher a la base', async () => {
    for (const handler of [route.GET, route.POST, route.PATCH, route.DELETE]) {
      const res = await handler();
      expect(res.status).toBe(410);
      expect((await res.json()).replacement).toBe('/api/legal-deadlines');
    }
    expect(prismaMock.dossier.findFirst).not.toHaveBeenCalled();
  });
});
describe('calendar : isolation entre cabinets', async () => {
  const route = await import('@/app/api/calendar/route');

  it('refuse sans session (401) sur GET, POST, PATCH et DELETE', async () => {
    expect((await route.GET(req('/api/calendar?tenantId=tenant-b'))).status).toBe(401);
    expect((await route.POST(req('/api/calendar', json({ tenantId: 'tenant-b', userId: 'u', title: 't', startDate: 'x', endDate: 'y' })))).status).toBe(401);
    expect((await route.PATCH(req('/api/calendar', json({ eventId: 'e' }, 'PATCH')))).status).toBe(401);
    expect((await route.DELETE(req('/api/calendar?eventId=e', { method: 'DELETE' }))).status).toBe(401);
  });

  it('GET ignore un tenantId force', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    await route.GET(req('/api/calendar?tenantId=tenant-b'));
    expect(prismaMock.calendarEvent.findMany.mock.calls[0][0].where.tenantId).toBe('tenant-a');
  });

  it('PATCH renvoie 404 pour un evenement d un autre cabinet', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.calendarEvent.findFirst.mockResolvedValue(null);
    const res = await route.PATCH(req('/api/calendar', json({ eventId: 'e-b', title: 'x' }, 'PATCH')));
    expect(res.status).toBe(404);
    expect(prismaMock.calendarEvent.update).not.toHaveBeenCalled();
  });

  it('PATCH ne permet pas de deplacer un evenement vers un autre cabinet', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.calendarEvent.findFirst.mockResolvedValue({ id: 'e-a' });
    prismaMock.calendarEvent.update.mockResolvedValue({ id: 'e-a' });
    await route.PATCH(req('/api/calendar', json({ eventId: 'e-a', tenantId: 'tenant-b', userId: 'u-b', title: 'ok' }, 'PATCH')));
    const data = prismaMock.calendarEvent.update.mock.calls[0][0].data;
    expect(data).toEqual({ title: 'ok' });
  });

  it('DELETE est limite au cabinet de la session', async () => {
    sessionMock.mockResolvedValue(lawyerA);
    prismaMock.calendarEvent.deleteMany.mockResolvedValue({ count: 0 });
    const res = await route.DELETE(req('/api/calendar?eventId=e-b', { method: 'DELETE' }));
    expect(res.status).toBe(404);
    expect(prismaMock.calendarEvent.deleteMany.mock.calls[0][0].where).toEqual({ id: 'e-b', tenantId: 'tenant-a' });
  });
});
