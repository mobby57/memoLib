import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  session: vi.fn(),
  rateLimit: vi.fn(),
  tenant: vi.fn(),
  batch: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/getServerSessionCompat', () => ({ getServerSessionCompat: mocks.session }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.rateLimit }));
vi.mock('@/lib/prisma', () => ({ withTenantContext: mocks.tenant, withTenantContextBatch: mocks.batch }));
vi.mock('@/lib/invitations', () => ({
  generateInvitationToken: () => ({ plainToken: 'test-token', tokenHash: 'test-hash' }),
}));
vi.mock('@/lib/email/email-service', () => ({ sendEmail: mocks.sendEmail }));

import { POST } from '@/app/api/dossiers/quick-invite/route';
import { getChecklistForType } from '@/lib/dossier/checklist-templates';

function request(body: unknown = { clientEmail: 'client@example.invalid', typeDossier: 'OQTF' }, raw = false) {
  return new Request('http://localhost:3010/api/dossiers/quick-invite', {
    method: 'POST',
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

describe('POST /api/dossiers/quick-invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ userId: 'clerk-lawyer' });
    mocks.session.mockResolvedValue({ user: { id: 'lawyer', tenantId: 'tenant', role: 'AVOCAT' } });
    mocks.rateLimit.mockResolvedValue({ success: true });
    mocks.tenant.mockResolvedValue(null);
    mocks.batch.mockResolvedValue([]);
    mocks.sendEmail.mockResolvedValue({ success: true, messageId: 'message-id' });
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3010');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('refuse une requête non authentifiée (401)', async () => {
    mocks.auth.mockResolvedValue({ userId: null });
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('applique la limitation de débit (429)', async () => {
    mocks.rateLimit.mockResolvedValue({ success: false });
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('refuse une session sans tenant (403)', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'lawyer', tenantId: null, role: 'AVOCAT' } });
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('refuse un rôle non autorisé (403)', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'client', tenantId: 'tenant', role: 'CLIENT' } });
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('refuse la création si l’URL publique est absente en production (500)', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('NODE_ENV', 'production');
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(mocks.batch).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('refuse un JSON invalide (400)', async () => {
    const response = await POST(request('{pas du json', true));
    expect(response.status).toBe(400);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('refuse un corps invalide (400)', async () => {
    const response = await POST(request({ clientEmail: 'pas-un-email', typeDossier: 'OQTF' }));
    expect(response.status).toBe(400);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('refuse un type de dossier inconnu (400)', async () => {
    const response = await POST(request({ clientEmail: 'client@example.invalid', typeDossier: 'INCONNU' }));
    expect(response.status).toBe(400);
    expect(mocks.batch).not.toHaveBeenCalled();
  });

  it('crée le dossier, la checklist et l’invitation puis envoie l’e-mail', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      inviteLink: 'http://localhost:3010/fr/invitation/test-token',
      checklistItems: getChecklistForType('OQTF').length,
      emailSent: true,
    });
    expect(mocks.batch).toHaveBeenCalledTimes(1);
    expect(mocks.batch.mock.calls[0][0]).toBe('tenant');
    expect(mocks.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'client@example.invalid' })
    );
  });

  it('crée le dossier même si l’envoi de l’e-mail échoue (emailSent false)', async () => {
    mocks.sendEmail.mockResolvedValue({ success: false, error: 'transporteur indisponible' });
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      inviteLink: 'http://localhost:3010/fr/invitation/test-token',
      emailSent: false,
    });
    expect(mocks.batch).toHaveBeenCalledTimes(1);
  });
});
