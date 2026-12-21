import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  withTenantContext: vi.fn(),
  sendEmail: vi.fn(),
  auditLog: vi.fn(),
  resendSend: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/auth/getServerSessionCompat', () => ({ getServerSessionCompat: mocks.session }));
vi.mock('@/lib/prisma', () => ({ withTenantContext: mocks.withTenantContext }));
vi.mock('@/lib/email/email-service', () => ({ sendEmail: mocks.sendEmail }));
vi.mock('@/lib/multichannel/audit-service', () => ({ auditService: { log: mocks.auditLog } }));
vi.mock('@/lib/multichannel/channel-service', () => ({ multiChannelService: {} }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('resend', () => ({
  Resend: class {
    emails = { send: mocks.resendSend };
  },
}));

import { POST } from '@/app/api/multichannel/messages/route';

const lawyer = { user: { id: 'u1', name: 'Me Dupont', email: 'dupont@cabinet.test', tenantId: 'tenant-a' } };

function post(body: unknown) {
  return POST(
    new NextRequest('http://localhost/api/multichannel/messages', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
}

const valid = {
  channel: 'email',
  recipient: 'client@example.test',
  subject: 'Bonjour',
  message: 'Votre dossier avance.',
};

describe('POST /api/multichannel/messages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('RESEND_API_KEY', 'test-key');
    mocks.session.mockResolvedValue(lawyer);
    mocks.findMany.mockResolvedValue([{ id: 'client-1', email: 'client@example.test' }]);
    mocks.withTenantContext.mockImplementation(async (_tenantId: string, op: (db: any) => unknown) =>
      op({ client: { findMany: mocks.findMany } })
    );
    mocks.sendEmail.mockResolvedValue({ success: true, messageId: 'm1' });
    mocks.auditLog.mockResolvedValue(undefined);
  });

  it('refuse sans session (401)', async () => {
    mocks.session.mockResolvedValue(null);
    const res = await post(valid);
    expect(res.status).toBe(401);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('refuse une session sans tenantId (403)', async () => {
    mocks.session.mockResolvedValue({ user: { id: 'u1', role: 'SUPER_ADMIN' } });
    const res = await post(valid);
    expect(res.status).toBe(403);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('refuse un destinataire au format invalide (400)', async () => {
    const res = await post({ ...valid, recipient: 'pas-un-email' });
    expect(res.status).toBe(400);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('refuse un JSON invalide (400)', async () => {
    const res = await post('{pas du json');
    expect(res.status).toBe(400);
  });

  it('refuse un destinataire qui n est pas un client du tenant (403)', async () => {
    mocks.findMany.mockResolvedValue([]);
    const res = await post({ ...valid, recipient: 'inconnu@example.test' });
    expect(res.status).toBe(403);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.resendSend).not.toHaveBeenCalled();
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it('cherche le client dans le tenant de la session uniquement', async () => {
    await post(valid);
    expect(mocks.withTenantContext).toHaveBeenCalledWith('tenant-a', expect.any(Function));
    expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-a' });
  });

  it('echappe le HTML du message', async () => {
    const res = await post({
      ...valid,
      message: '<script>alert(1)</script><a href="https://phish.test">cliquez</a><img src=x onerror=alert(1)>',
    });
    expect(res.status).toBe(200);
    const html: string = mocks.sendEmail.mock.calls[0][0].html;
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<a href');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
  });

  it('echappe le nom de l auteur dans le pied de message', async () => {
    mocks.session.mockResolvedValue({ user: { ...lawyer.user, name: '<b>Pirate</b>' } });
    await post(valid);
    const html: string = mocks.sendEmail.mock.calls[0][0].html;
    expect(html).not.toContain('<b>Pirate');
    expect(html).toContain('&lt;b&gt;Pirate');
  });

  it('envoie via email-service, jamais directement via resend', async () => {
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(mocks.sendEmail).toHaveBeenCalledTimes(1);
    expect(mocks.sendEmail.mock.calls[0][0]).toMatchObject({
      to: 'client@example.test',
      replyTo: 'dupont@cabinet.test',
    });
    expect(mocks.resendSend).not.toHaveBeenCalled();
  });

  it('journalise l audit apres un envoi reussi, avec le client trouve en base', async () => {
    await post({ ...valid, dossierId: 'd1' });
    expect(mocks.auditLog).toHaveBeenCalledTimes(1);
    expect(mocks.auditLog.mock.calls[0][0]).toMatchObject({
      action: 'MESSAGE_SENT',
      channel: 'EMAIL',
      tenantId: 'tenant-a',
      clientId: 'client-1',
    });
  });

  it('un echec d audit ne transforme pas un envoi reussi en erreur', async () => {
    mocks.auditLog.mockRejectedValue(new Error('audit down'));
    const res = await post(valid);
    expect(res.status).toBe(200);
  });

  it('repond 503 explicite si le service email n est pas configure, sans simulation', async () => {
    mocks.sendEmail.mockResolvedValue({ success: false, error: 'Aucun transporteur email configure' });
    const res = await post(valid);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(JSON.stringify(json)).not.toMatch(/simulation|file d'attente/i);
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it('repond 502 sur un autre echec d envoi, sans audit', async () => {
    mocks.sendEmail.mockResolvedValue({ success: false, error: 'SMTP refuse' });
    const res = await post(valid);
    expect(res.status).toBe(502);
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it('refuse un canal non pris en charge (501) sans rien envoyer', async () => {
    const res = await post({ ...valid, channel: 'sms' });
    expect(res.status).toBe(501);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
    expect(mocks.auditLog).not.toHaveBeenCalled();
  });

  it('ignore un faux positif du joker SQL : seul l egalite exacte est acceptee (403)', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'client-2', email: 'bob@example.test' }]);
    const res = await post({ ...valid, recipient: '_ob@example.test' });
    expect(res.status).toBe(403);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('accepte le client malgre une difference de casse en base', async () => {
    mocks.findMany.mockResolvedValue([{ id: 'client-3', email: ' Client@Example.test ' }]);
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(mocks.auditLog.mock.calls[0][0]).toMatchObject({ clientId: 'client-3' });
  });

  it('refuse un objet contenant un retour a la ligne (400)', async () => {
    const res = await post({ ...valid, subject: 'Bonjour\r\nBcc: autre@example.test' });
    expect(res.status).toBe(400);
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });

  it('fournit une version texte brute, sans entites HTML', async () => {
    await post({ ...valid, message: 'Dossier A & B <urgent>' });
    const text: string = mocks.sendEmail.mock.calls[0][0].text;
    expect(text).toContain('Dossier A & B <urgent>');
    expect(text).not.toContain('&amp;');
    expect(text).not.toContain('&lt;');
  });
});