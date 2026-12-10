import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sessionMock = vi.fn();
vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: () => sessionMock(),
}));

const prismaMock = { emailAccount: { upsert: vi.fn() } };
vi.mock('@/lib/prisma', () => ({
  default: prismaMock,
  prisma: prismaMock,
  getSecurePrisma: async () => prismaMock,
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const generateICS = vi.fn().mockReturnValue('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
vi.mock('@/lib/calendar/calendar-service', () => ({ calendarService: { generateICS: (...a: unknown[]) => generateICS(...a) } }));

const lawyerA = { user: { id: 'user-a', tenantId: 'tenant-a', role: 'AVOCAT' } };
const saved = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env.OAUTH_STATE_SECRET = 'test-oauth-state-secret-0123456789abcdef';
  sessionMock.mockResolvedValue(lawyerA);
});
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
});

describe('oauth-state', async () => {
  const { createOAuthState, verifyOAuthState } = await import('@/lib/security/oauth-state');
  const ctx = { provider: 'gmail', tenantId: 'tenant-a', userId: 'user-a' };

  it('accepte un state valide de la bonne session', () => {
    const s = createOAuthState(ctx)!;
    expect(verifyOAuthState(s, ctx)).toMatchObject(ctx);
  });

  it('refuse un state non signe (ancien format forgeable)', () => {
    const forged = Buffer.from(JSON.stringify({ tenantId: 'tenant-victime', userId: 'x' })).toString('base64url');
    expect(verifyOAuthState(forged, ctx)).toBeNull();
  });

  it('refuse un state modifie, expire, ou d un autre fournisseur/cabinet/utilisateur', () => {
    const s = createOAuthState(ctx)!;
    const [body, sig] = s.split('.');
    const tampered = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), tenantId: 'tenant-b' })).toString('base64url');
    expect(verifyOAuthState(`${tampered}.${sig}`, ctx)).toBeNull();
    expect(verifyOAuthState(s, { ...ctx, provider: 'outlook' })).toBeNull();
    expect(verifyOAuthState(s, { ...ctx, tenantId: 'tenant-b' })).toBeNull();
    expect(verifyOAuthState(s, { ...ctx, userId: 'user-b' })).toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect(verifyOAuthState(s, ctx)).toBeNull();
    vi.useRealTimers();
  });

  it('echec ferme sans secret configure', () => {
    delete process.env.OAUTH_STATE_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect(createOAuthState(ctx)).toBeNull();
  });

  it('ne retombe jamais sur NEXTAUTH_SECRET (un secret = un usage)', () => {
    delete process.env.OAUTH_STATE_SECRET;
    process.env.NEXTAUTH_SECRET = 'x'.repeat(64);
    expect(createOAuthState(ctx)).toBeNull();
  });

  it('refuse un secret trop court (< 32 caracteres)', () => {
    process.env.OAUTH_STATE_SECRET = 'trop-court';
    expect(createOAuthState(ctx)).toBeNull();
    expect(verifyOAuthState('a.b', ctx)).toBeNull();
  });
});

describe('callbacks OAuth email', async () => {
  const gmail = await import('@/app/api/email/connect/gmail/callback/route');
  const outlook = await import('@/app/api/email/connect/outlook/callback/route');
  const { createOAuthState } = await import('@/lib/security/oauth-state');

  const call = (handler: typeof gmail.GET, state: string | null) =>
    handler(new NextRequest(`http://localhost/cb?code=abc${state ? `&state=${encodeURIComponent(state)}` : ''}`));

  it('un state forge pour un autre cabinet ne declenche aucun echange de jeton ni ecriture', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const forged = Buffer.from(JSON.stringify({ tenantId: 'tenant-victime', userId: 'user-victime' })).toString('base64url');
    for (const handler of [gmail.GET, outlook.GET]) {
      const res = await call(handler, forged);
      expect(res.headers.get('location')).toContain('error=invalid_state');
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prismaMock.emailAccount.upsert).not.toHaveBeenCalled();
  });

  it('un state valide d un autre utilisateur est refuse (CSRF)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const other = createOAuthState({ tenantId: 'tenant-a', userId: 'autre-user', provider: 'gmail' })!;
    const res = await call(gmail.GET, other);
    expect(res.headers.get('location')).toContain('error=invalid_state');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sans session, redirige vers la connexion', async () => {
    sessionMock.mockResolvedValue(null);
    const res = await call(gmail.GET, createOAuthState({ tenantId: 'tenant-a', userId: 'user-a', provider: 'gmail' })!);
    expect(res.headers.get('location')).toContain('/auth/login');
  });
});

describe('calendar/ics', async () => {
  const route = await import('@/app/api/calendar/ics/route');

  it('refuse sans session (401) et pour un client (403)', async () => {
    sessionMock.mockResolvedValue(null);
    expect((await route.GET()).status).toBe(401);
    sessionMock.mockResolvedValue({ user: { id: 'c', tenantId: 'tenant-a', role: 'CLIENT' } });
    expect((await route.GET()).status).toBe(403);
    expect(generateICS).not.toHaveBeenCalled();
  });

  it('genere le flux du cabinet de la session uniquement', async () => {
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(generateICS).toHaveBeenCalledWith('tenant-a');
    expect(res.headers.get('content-disposition')).not.toContain('tenant-a');
  });
});

describe('tools/dedup-check', async () => {
  const route = await import('@/app/api/tools/dedup-check/route');
  const req = (body: unknown) =>
    new Request('http://localhost/api/tools/dedup-check', { method: 'POST', body: JSON.stringify(body) });

  it('refuse sans session (401)', async () => {
    sessionMock.mockResolvedValue(null);
    expect((await route.POST(req({ firstName: 'a', lastName: 'b' }))).status).toBe(401);
  });

  it('refuse un client (403)', async () => {
    sessionMock.mockResolvedValue({ user: { id: 'c', tenantId: 'tenant-a', role: 'CLIENT' } });
    expect((await route.POST(req({ firstName: 'a', lastName: 'b' }))).status).toBe(403);
  });

  it('accepte un avocat en dry-run', async () => {
    const res = await route.POST(req({ firstName: 'Jean', lastName: 'Dupont' }));
    expect(res.status).toBe(200);
  });
});

describe('ai/form-suggestions', async () => {
  const route = await import('@/app/api/ai/form-suggestions/route');

  it('refuse sans session (401) et ne contacte pas le moteur IA', async () => {
    sessionMock.mockResolvedValue(null);
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await route.POST(
      new NextRequest('http://localhost/api/ai/form-suggestions', { method: 'POST', body: JSON.stringify({ formId: 'f', fieldId: 'x', context: {} }) })
    );
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
