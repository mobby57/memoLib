import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  session: vi.fn(),
  rateLimit: vi.fn(),
  transaction: vi.fn(),
  clientUpsert: vi.fn(),
  dossierCreate: vi.fn(),
  checklistCreateMany: vi.fn(),
  invitationCreate: vi.fn(),
  sendEmail: vi.fn(),
  logWarn: vi.fn(),
}));

vi.mock('@clerk/nextjs/server', () => ({ auth: mocks.auth }));
vi.mock('@/lib/auth/getServerSessionCompat', () => ({ getServerSessionCompat: mocks.session }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.rateLimit }));
vi.mock('@/lib/prisma', () => ({ withTenantContextTransaction: mocks.transaction }));
vi.mock('@/lib/invitations', () => ({
  generateInvitationToken: () => ({ plainToken: 'test-token', tokenHash: 'test-hash' }),
}));
vi.mock('@/lib/email/email-service', () => ({ sendEmail: mocks.sendEmail }));
vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.logWarn, error: vi.fn(), info: vi.fn() } }));

import { POST } from '@/app/api/dossiers/quick-invite/route';
import { getChecklistForType } from '@/lib/dossier/checklist-templates';

const fakeTransaction = {
  client: { upsert: mocks.clientUpsert },
  dossier: { create: mocks.dossierCreate },
  dossierChecklistItem: { createMany: mocks.checklistCreateMany },
  invitation: { create: mocks.invitationCreate },
};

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
    mocks.transaction.mockImplementation(async (_tenantId: string, operation: (tx: unknown) => Promise<unknown>) =>
      operation(fakeTransaction)
    );
    mocks.clientUpsert.mockResolvedValue({ id: 'client-from-upsert' });
    mocks.dossierCreate.mockResolvedValue({});
    mocks.checklistCreateMany.mockResolvedValue({ count: 0 });
    mocks.invitationCreate.mockResolvedValue({});
    mocks.sendEmail.mockResolvedValue({ success: true, messageId: 'message-id' });
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3010');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('refuse une requête non authentifiée (401)', async () => {
    mocks.auth.mockResolvedValue({ userId: null });
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('applique la limitation de débit (429)', async () => {
    mocks.rateLimit.mockResolvedValue({ success: false });
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuse une session sans tenant (403)', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'lawyer', tenantId: null, role: 'AVOCAT' } });
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuse un rôle non autorisé (403)', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'client', tenantId: 'tenant', role: 'CLIENT' } });
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuse la création si l’URL publique est absente en production (500)', async () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    vi.stubEnv('NODE_ENV', 'production');
    const response = await POST(request());
    expect(response.status).toBe(500);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('refuse un JSON invalide (400)', async () => {
    const response = await POST(request('{pas du json', true));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuse un corps invalide (400)', async () => {
    const response = await POST(request({ clientEmail: 'pas-un-email', typeDossier: 'OQTF' }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('refuse un type de dossier inconnu (400)', async () => {
    const response = await POST(request({ clientEmail: 'client@example.invalid', typeDossier: 'INCONNU' }));
    expect(response.status).toBe(400);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });

  it('crée le dossier, la checklist et l’invitation dans une seule transaction du tenant, puis envoie l’e-mail', async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      inviteLink: 'http://localhost:3010/fr/invitation/test-token',
      checklistItems: getChecklistForType('OQTF').length,
      emailSent: true,
    });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.transaction.mock.calls[0][0]).toBe('tenant');
    expect(mocks.clientUpsert).toHaveBeenCalledTimes(1);
    expect(mocks.dossierCreate).toHaveBeenCalledTimes(1);
    expect(mocks.checklistCreateMany).toHaveBeenCalledTimes(1);
    expect(mocks.invitationCreate).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: 'client@example.invalid' }));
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
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
  });

  it('répond 200 avec emailSent false si l’envoi lève une exception, sans journaliser l’adresse', async () => {
    mocks.sendEmail.mockRejectedValue(new Error('Recipient rejected: client@example.invalid'));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      inviteLink: 'http://localhost:3010/fr/invitation/test-token',
      emailSent: false,
    });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.logWarn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(mocks.logWarn.mock.calls[0]);
    expect(logged).not.toContain('client@example.invalid');
    expect(logged).not.toContain('test-token');
  });

  describe('course sur le client', () => {
    it('rattache le dossier au client existant renvoyé par l’upsert', async () => {
      mocks.clientUpsert.mockResolvedValue({ id: 'existing-client' });
      const response = await POST(request());
      expect(response.status).toBe(200);
      expect(mocks.dossierCreate.mock.calls[0][0].data.clientId).toBe('existing-client');
    });

    it('rattache le dossier au client créé en parallèle par une autre requête', async () => {
      // L'autre requête a créé le client entre-temps : l'upsert renvoie son id, pas un id
      // calculé par cette requête. Le dossier doit utiliser cet id.
      mocks.clientUpsert.mockResolvedValue({ id: 'client-created-concurrently' });
      await POST(request());
      const createArgs = mocks.clientUpsert.mock.calls[0][0];
      expect(mocks.dossierCreate.mock.calls[0][0].data.clientId).toBe('client-created-concurrently');
      expect(mocks.dossierCreate.mock.calls[0][0].data.clientId).not.toBe(createArgs.create.id);
    });

    it('fait la recherche et la création du client dans la même transaction que le dossier', async () => {
      const order: string[] = [];
      mocks.transaction.mockImplementation(async (_t: string, operation: (tx: unknown) => Promise<unknown>) => {
        order.push('begin');
        const result = await operation(fakeTransaction);
        order.push('commit');
        return result;
      });
      mocks.clientUpsert.mockImplementation(async () => {
        order.push('client');
        return { id: 'c1' };
      });
      mocks.dossierCreate.mockImplementation(async () => {
        order.push('dossier');
        return {};
      });
      await POST(request());
      expect(order).toEqual(['begin', 'client', 'dossier', 'commit']);
    });
  });

  describe('gestion des conflits d’unicité (P2002)', () => {
    it('répond 409 avec un message exact, sans prétendre qu’une invitation existe déjà', async () => {
      mocks.transaction.mockRejectedValue({ code: 'P2002', meta: { target: ['numero'] } });
      const response = await POST(request());
      expect(response.status).toBe(409);
      const body = await response.json();
      expect(body.error).not.toMatch(/invitation est déjà en cours/i);
      expect(body.error).toMatch(/Réessayez/);
      expect(mocks.sendEmail).not.toHaveBeenCalled();
    });

    it('journalise le conflit sans l’e-mail ni le jeton', async () => {
      mocks.transaction.mockRejectedValue({ code: 'P2002', meta: { target: ['tenantId', 'email'] } });
      await POST(request());
      expect(mocks.logWarn).toHaveBeenCalledTimes(1);
      const logged = JSON.stringify(mocks.logWarn.mock.calls[0]);
      expect(logged).not.toContain('client@example.invalid');
      expect(logged).not.toContain('test-token');
      expect(logged).not.toContain('test-hash');
      expect(logged).toContain('P2002');
    });

    it('propage les autres erreurs sans envoyer d’e-mail', async () => {
      mocks.transaction.mockRejectedValue(new Error('base indisponible'));
      await expect(POST(request())).rejects.toThrow('base indisponible');
      expect(mocks.sendEmail).not.toHaveBeenCalled();
    });
  });

  // Comportement actuel documenté (non-régression) : aucune garde anti-doublon d'invitation.
  // Deux appels identiques créent deux dossiers et deux invitations. Garde à traiter dans un ticket séparé.
  it('crée un nouveau dossier à chaque appel pour le même client et le même type (pas de garde anti-doublon)', async () => {
    await POST(request());
    await POST(request());
    expect(mocks.dossierCreate).toHaveBeenCalledTimes(2);
    expect(mocks.invitationCreate).toHaveBeenCalledTimes(2);
  });
});
