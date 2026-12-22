import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// clerkMiddleware(handler) renvoie le handler tel quel : on appelle donc la logique reelle de proxy.ts.
vi.mock('@clerk/nextjs/server', () => ({
  clerkMiddleware: (handler: unknown) => handler,
  createRouteMatcher: () => () => false,
}));

import proxy from '@/proxy';

async function cspFor(path: string): Promise<string> {
  const auth = Object.assign(vi.fn().mockResolvedValue({ userId: null }), { protect: vi.fn() });
  const handler = proxy as unknown as (a: unknown, r: NextRequest) => Promise<Response>;
  const res = await handler(auth, new NextRequest(`http://localhost${path}`));
  return res.headers.get('content-security-policy') ?? '';
}

describe('CSP servie par proxy.ts', () => {
  it('est posee sur une page localisee', async () => {
    const csp = await cspFor('/fr');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).toMatch(/'nonce-[^']+'/);
    expect(csp).not.toContain("'unsafe-eval'");
  });

  it('autorise Clerk (authentification) et le CAPTCHA Cloudflare', async () => {
    const csp = await cspFor('/fr');
    expect(csp).toContain('https://clerk.memolib.space');
    expect(csp).toContain('https://challenges.cloudflare.com');
  });

  it('ne contient plus Vercel, azurewebsites ni Twilio (application hebergee sur Railway)', async () => {
    const csp = await cspFor('/fr');
    expect(csp).not.toMatch(/vercel\.live/);
    expect(csp).not.toMatch(/vercel-scripts\.com/);
    expect(csp).not.toMatch(/azurewebsites\.net/);
    expect(csp).not.toMatch(/twilio\.com/);
  });

  it('garde les protections de base', async () => {
    const csp = await cspFor('/fr');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
  });
});
