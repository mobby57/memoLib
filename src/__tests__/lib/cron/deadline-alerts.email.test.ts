// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => {
  const tx = {
    legalDeadline: { findMany: vi.fn(), update: vi.fn(async () => ({})) },
    deadlineAlert: { findFirst: vi.fn(), create: vi.fn(async () => ({})) },
    notification: { findFirst: vi.fn(async () => null), create: vi.fn(async () => ({})) },
    user: { findUnique: vi.fn() },
  };
  return {
    tx,
    sendEmail: vi.fn(async (_mail: any) => ({ success: true })),
    loggerError: vi.fn(),
  };
});

vi.mock('@/lib/prisma', () => ({
  prisma: { tenant: { findMany: vi.fn(async () => [{ id: 't1' }]) } },
  withTenantContextTransaction: vi.fn(async (_tenantId: string, fn: (tx: any) => Promise<unknown>) => fn(m.tx)),
}));
vi.mock('@/lib/email/email-service', () => ({
  sendEmail: m.sendEmail,
  emailTemplates: {
    deadlineAlert: (d: any) => ({ subject: `Echeance ${d.dossierNumero}`, html: `<p>${d.clientName}</p><a href="${d.lienDossier}">x</a>` }),
  },
}));
vi.mock('@/lib/logger', () => ({ logger: { error: m.loggerError, warn: vi.fn(), info: vi.fn() } }));

import { checkDeadlineAlerts } from '@/lib/cron/deadline-alerts';

const j7Deadline = () => ({
  id: 'dl1',
  label: 'Recours',
  createdBy: 'u-creator',
  dueDate: new Date(Date.now() + 5 * 86_400_000),
  Dossier: { id: 'd1', numero: 'DOS-1', typeDossier: 'RECOURS_OQTF', clientNom: '<b>X</b>', responsableId: 'u1' },
});

function queue(j7: any[]) {
  m.tx.legalDeadline.findMany.mockReset();
  m.tx.legalDeadline.findMany
    .mockResolvedValueOnce(j7)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([]);
}

describe('cron deadline-alerts : envoi email', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.tx.deadlineAlert.findFirst.mockResolvedValue(null);
    m.tx.user.findUnique.mockResolvedValue({ email: 'avocat@example.com' });
  });

  it('envoie un email J-7 au responsable, avec les valeurs echappees', async () => {
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(m.sendEmail).toHaveBeenCalledTimes(1);
    const mail = m.sendEmail.mock.calls[0][0];
    expect(mail.to).toBe('avocat@example.com');
    expect(mail.html).toContain('&lt;b&gt;X&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>X</b>');
    expect(mail.html).toContain('/fr/admin/dossiers/d1');
    expect(m.tx.user.findUnique).toHaveBeenCalledWith({ where: { id: 'u1' }, select: { email: true } });
  });

  it('envoie l email apres la mise a jour en base (hors transaction)', async () => {
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    const updateOrder = m.tx.legalDeadline.update.mock.invocationCallOrder[0];
    const sendOrder = m.sendEmail.mock.invocationCallOrder[0];
    expect(updateOrder).toBeLessThan(sendOrder);
  });

  it('n envoie rien si le destinataire n a pas d email, et le journalise', async () => {
    m.tx.user.findUnique.mockResolvedValue(null);
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(m.sendEmail).not.toHaveBeenCalled();
    expect(m.loggerError).toHaveBeenCalledWith(
      'Alerte echeance : email du destinataire introuvable',
      undefined,
      { deadlineId: 'dl1' }
    );
  });

  it('n envoie pas deux fois une alerte deja enregistree recemment', async () => {
    m.tx.deadlineAlert.findFirst.mockResolvedValue({ id: 'recent' });
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it('journalise un echec d envoi sans interrompre le cron', async () => {
    m.sendEmail.mockResolvedValueOnce({ success: false, error: 'smtp down' } as any);
    queue([j7Deadline()]);
    await expect(checkDeadlineAlerts()).resolves.toBeUndefined();
    expect(m.loggerError).toHaveBeenCalledWith('Echec envoi email alerte echeance', undefined, {
      tenantId: 't1',
      error: 'smtp down',
    });
  });
});

describe('cron deadline-alerts : drapeau apres envoi', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.tx.deadlineAlert.findFirst.mockResolvedValue(null);
    m.tx.user.findUnique.mockResolvedValue({ email: 'avocat@example.com' });
  });

  const flagCalls = () =>
    m.tx.legalDeadline.update.mock.calls.filter((c: any[]) => c[0]?.data?.alertJ7Sent === true);

  it('pose alertJ7Sent apres un envoi reussi, et pas avant', async () => {
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    const calls = flagCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toEqual({ where: { id: 'dl1' }, data: { alertJ7Sent: true } });
    const flagIndex = m.tx.legalDeadline.update.mock.calls.findIndex((c: any[]) => c[0]?.data?.alertJ7Sent === true);
    const flagOrder = m.tx.legalDeadline.update.mock.invocationCallOrder[flagIndex];
    expect(m.sendEmail.mock.invocationCallOrder[0]).toBeLessThan(flagOrder);
  });

  it('ne pose pas le drapeau si l envoi echoue (nouvelle tentative au prochain passage)', async () => {
    m.sendEmail.mockResolvedValueOnce({ success: false, error: 'smtp down' } as any);
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(flagCalls()).toHaveLength(0);
  });

  it('pose le drapeau tout de suite s il n y a pas de destinataire', async () => {
    m.tx.user.findUnique.mockResolvedValue(null);
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(flagCalls()).toHaveLength(1);
    expect(m.sendEmail).not.toHaveBeenCalled();
  });

  it('ne pose pas le drapeau si une tentative recente existe', async () => {
    m.tx.deadlineAlert.findFirst.mockResolvedValue({ id: 'recent' });
    queue([j7Deadline()]);
    await checkDeadlineAlerts();
    expect(flagCalls()).toHaveLength(0);
  });
});