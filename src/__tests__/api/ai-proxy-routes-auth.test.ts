import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { checkRateLimit } from '@/lib/rate-limit';
import { POST as analyze } from '@/app/api/ai/analyze/route';
import { POST as generate } from '@/app/api/ai/generate/route';

vi.mock('@/lib/auth/getServerSessionCompat', () => ({ getServerSessionCompat: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const routes = [
  { name: '/api/ai/analyze', handler: analyze, upstream: '/api/analysis/analyze' },
  { name: '/api/ai/generate', handler: generate, upstream: '/api/generation/generate' },
];

const request = (name: string, body: string) =>
  new NextRequest(`http://localhost${name}`, { method: 'POST', body });

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.mocked(getServerSessionCompat).mockReset();
  vi.mocked(checkRateLimit).mockReset();
  vi.mocked(checkRateLimit).mockResolvedValue({ success: true, remaining: 10, reset: new Date() } as never);
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe.each(routes)('POST $name', ({ name, handler, upstream }) => {
  it('refuse une requête non authentifiée sans appeler le service IA', async () => {
    vi.mocked(getServerSessionCompat).mockResolvedValue(null);
    const response = await handler(request(name, '{"text":"x"}'));
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuse un utilisateur sans cabinet', async () => {
    vi.mocked(getServerSessionCompat).mockResolvedValue({ user: { id: 'u1' } } as never);
    const response = await handler(request(name, '{"text":"x"}'));
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('applique la limite de débit par cabinet', async () => {
    vi.mocked(getServerSessionCompat).mockResolvedValue({ user: { id: 'u1', tenantId: 't1' } } as never);
    vi.mocked(checkRateLimit).mockResolvedValue({ success: false, remaining: 0, reset: new Date() } as never);
    const response = await handler(request(name, '{"text":"x"}'));
    expect(response.status).toBe(429);
    expect(vi.mocked(checkRateLimit).mock.calls[0]?.[1]).toBe('ai');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuse un corps trop volumineux', async () => {
    vi.mocked(getServerSessionCompat).mockResolvedValue({ user: { id: 'u1', tenantId: 't1' } } as never);
    const response = await handler(request(name, JSON.stringify({ text: 'a'.repeat(100_001) })));
    expect(response.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('transmet la requête d’un utilisateur authentifié', async () => {
    vi.mocked(getServerSessionCompat).mockResolvedValue({ user: { id: 'u1', tenantId: 't1' } } as never);
    const response = await handler(request(name, '{"text":"x"}'));
    expect(response.status).toBe(200);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(upstream);
  });
});
