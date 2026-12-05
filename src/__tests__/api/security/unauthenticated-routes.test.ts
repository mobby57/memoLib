import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sessionMock = vi.fn();
vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: () => sessionMock(),
}));

const prismaMock = {
  dossier: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
  emailLog: { create: vi.fn() },
  case: { create: vi.fn() },
};
vi.mock('@/lib/prisma', () => ({
  default: prismaMock,
  prisma: prismaMock,
  getSecurePrisma: async () => prismaMock,
  getSystemPrisma: () => prismaMock,
}));
vi.mock('@prisma/client', () => ({
  PrismaClient: function PrismaClient() {
    return prismaMock;
  },
}));

const sendEmailMock = vi.fn();
vi.mock('@/lib/email/email-service', () => ({ sendEmail: (...a: unknown[]) => sendEmailMock(...a) }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const checkAICostLimit = vi.fn().mockResolvedValue({ allowed: true });
const recordAIUsage = vi.fn();
vi.mock('@/lib/billing/cost-guard', () => ({
  checkAICostLimit: (...a: unknown[]) => checkAICostLimit(...a),
  recordAIUsage: (...a: unknown[]) => recordAIUsage(...a),
}));
vi.mock('@/lib/monitoring', () => ({
  traceAsync: (_n: string, fn: () => unknown) => fn(),
  collectMetric: vi.fn(),
}));
vi.mock('@/lib/notifications', () => ({ registerSSEClient: vi.fn(), unregisterSSEClient: vi.fn() }));

const req = (url: string, init?: RequestInit) => new NextRequest(`http://localhost${url}`, init as never);
const post = (body: unknown, headers: Record<string, string> = {}) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

const saved = { ...process.env };
beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.mockResolvedValue(null);
  delete process.env.CRON_SECRET;
  delete process.env.EMAIL_WEBHOOK_SECRET;
  delete process.env.INBOX_WEBHOOK_SECRET;
});
afterEach(() => {
  process.env = { ...saved };
});

describe('cron/relance-pieces', async () => {
  const route = await import('@/app/api/cron/relance-pieces/route');

  it('refuse (401) si CRON_SECRET n est pas configure, sans envoyer d email', async () => {
    const res = await route.GET(req('/api/cron/relance-pieces'));
    expect(res.status).toBe(401);
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(prismaMock.dossier.findMany).not.toHaveBeenCalled();
  });

  it('refuse (401) avec un mauvais secret', async () => {
    process.env.CRON_SECRET = 'bon-secret';
    const res = await route.GET(req('/api/cron/relance-pieces', { headers: { authorization: 'Bearer mauvais' } }));
    expect(res.status).toBe(401);
    expect(prismaMock.dossier.findMany).not.toHaveBeenCalled();
  });

  it('accepte le bon secret', async () => {
    process.env.CRON_SECRET = 'bon-secret';
    const res = await route.GET(req('/api/cron/relance-pieces', { headers: { authorization: 'Bearer bon-secret' } }));
    expect(res.status).toBe(200);
  });
});

describe('notifications/stream', async () => {
  const route = await import('@/app/api/notifications/stream/route');

  it('refuse (401) sans session meme avec ?userId=', async () => {
    const res = await route.GET(req('/api/notifications/stream?userId=victime'));
    expect(res.status).toBe(401);
  });

  it('abonne l utilisateur de la session, pas celui de l URL', async () => {
    sessionMock.mockResolvedValue({ user: { id: 'moi', tenantId: 't' } });
    const notif = await import('@/lib/notifications');
    const ac = new AbortController();
    const res = await route.GET(new NextRequest('http://localhost/api/notifications/stream?userId=victime', { signal: ac.signal }));
    expect(res.status).toBe(200);
    expect((notif.registerSSEClient as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('moi');
    ac.abort();
  });
});

describe('ai/chat', async () => {
  const route = await import('@/app/api/ai/chat/route');

  it('refuse (401) sans session', async () => {
    const res = await route.POST(req('/api/ai/chat', post({ message: 'dossier', tenantId: 'autre' })));
    expect(res.status).toBe(401);
    expect(checkAICostLimit).not.toHaveBeenCalled();
  });

  it('impute l usage au cabinet de la session, pas a celui du corps', async () => {
    sessionMock.mockResolvedValue({ user: { id: 'u', tenantId: 'tenant-a' } });
    const res = await route.POST(req('/api/ai/chat', post({ message: 'dossier', tenantId: 'tenant-b' })));
    expect(res.status).toBe(200);
    expect(checkAICostLimit).toHaveBeenCalledWith('tenant-a');
    expect(recordAIUsage.mock.calls[0][0].tenantId).toBe('tenant-a');
  });
});

describe('webhooks/inbox', async () => {
  const route = await import('@/app/api/webhooks/inbox/route');

  it('refuse le secret par defaut quand INBOX_WEBHOOK_SECRET est absent', async () => {
    const res = await route.POST(req('/api/webhooks/inbox', post({}, { 'x-webhook-secret': 'inbox-secret' })));
    expect(res.status).toBe(401);
  });
});

describe('crons : echec ferme', async () => {
  const cases: Array<[string, string, (m: any) => Promise<Response>]> = [
    ['email-sync', '@/app/api/cron/email-sync/route', (m) => m.GET(req('/api/cron/email-sync'))],
    ['invoice-reminders', '@/app/api/cron/invoice-reminders/route', (m) => m.GET(req('/api/cron/invoice-reminders'))],
    ['trial-expiry', '@/app/api/cron/trial-expiry/route', (m) => m.GET(req('/api/cron/trial-expiry'))],
    ['deadline-email-alerts', '@/app/api/cron/deadline-email-alerts/route', (m) => m.GET(req('/api/cron/deadline-email-alerts'))],
  ];
  for (const [name, path, call] of cases) {
    it(`${name} refuse sans CRON_SECRET configure`, async () => {
      const mod = await import(/* @vite-ignore */ path);
      const res = await call(mod);
      expect([401, 503]).toContain(res.status);
    });
  }

  it('cost-alerts refuse un en-tete x-vercel-cron forge', async () => {
    process.env.CRON_SECRET = 'bon';
    vi.resetModules();
    const mod = await import('@/app/api/cron/cost-alerts/route');
    const res = await mod.GET(req('/api/cron/cost-alerts', { headers: { 'x-vercel-cron': '1' } }));
    expect(res.status).toBe(401);
  });
});

describe('webhooks/email', async () => {
  const route = await import('@/app/api/webhooks/email/route');
  const body = { sender: 'a@b.c', subject: 'OQTF', body: 'Obligation de quitter' };

  it('refuse (401) sans secret configure et ne cree rien', async () => {
    const res = await route.POST(req('/api/webhooks/email', post(body)));
    expect(res.status).toBe(401);
    expect(prismaMock.emailLog.create).not.toHaveBeenCalled();
    expect(prismaMock.case.create).not.toHaveBeenCalled();
  });

  it('refuse (401) avec un mauvais secret', async () => {
    process.env.EMAIL_WEBHOOK_SECRET = 'bon';
    const res = await route.POST(req('/api/webhooks/email', post(body, { 'x-webhook-secret': 'mauvais' })));
    expect(res.status).toBe(401);
    expect(prismaMock.emailLog.create).not.toHaveBeenCalled();
  });
});
