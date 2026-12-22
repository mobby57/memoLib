import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sessionMock = vi.fn();
vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: () => sessionMock(),
}));

const store: Array<Record<string, any>> = [];
const approvalMock = {
  findFirst: vi.fn(async ({ where }: any) =>
    store.find((r) =>
      Object.entries(where).every(([k, v]) => r[k] === v)
    ) ?? null
  ),
  create: vi.fn(async ({ data }: any) => {
    const row = { id: `id-${store.length + 1}`, status: 'PENDING', ...data };
    store.push(row);
    return { id: row.id };
  }),
  updateMany: vi.fn(async ({ where, data }: any) => {
    const rows = store.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
    rows.forEach((r) => Object.assign(r, data));
    return { count: rows.length };
  }),
  findMany: vi.fn(async () => []),
};
vi.mock('@/lib/prisma', () => ({ default: { outboundEmailApproval: approvalMock }, prisma: { outboundEmailApproval: approvalMock } }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const sendEmailMock = vi.fn();
vi.mock('@/lib/email/email-service', () => ({ sendEmail: (...a: unknown[]) => sendEmailMock(...a) }));

const lawyerA = { user: { id: 'user-a', tenantId: 'tenant-a', role: 'AVOCAT' } };
const base = { tenantId: 'tenant-a', source: 'cron/test', to: 'client@example.com', subject: 'Rappel', html: '<p>x</p>' };

beforeEach(() => {
  vi.clearAllMocks();
  store.length = 0;
  sessionMock.mockResolvedValue(null);
  sendEmailMock.mockResolvedValue({ success: true, messageId: 'm1' });
});

describe('file d approbation : queueClientEmail', () => {
  it('met en attente sans envoyer', async () => {
    const { queueClientEmail } = await import('@/lib/email/outbound-approval');
    const r = await queueClientEmail(base);
    expect(r.queued).toBe(true);
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(store[0].status).toBe('PENDING');
  });

  it('ne cree pas de doublon pour la meme cle', async () => {
    const { queueClientEmail } = await import('@/lib/email/outbound-approval');
    await queueClientEmail({ ...base, dedupeKey: 'k' });
    const second = await queueClientEmail({ ...base, dedupeKey: 'k' });
    expect(second.duplicate).toBe(true);
    expect(store).toHaveLength(1);
  });
});

describe('file d approbation : approbation par un avocat', () => {
  it('envoie une seule fois et enregistre l approbateur', async () => {
    const { queueClientEmail, approveOutboundEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail(base);
    const first = await approveOutboundEmail(approvalId!, 'tenant-a', 'user-a');
    const second = await approveOutboundEmail(approvalId!, 'tenant-a', 'user-a');
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    expect(store[0]).toMatchObject({ status: 'SENT', decidedBy: 'user-a' });
  });

  it('un autre cabinet ne peut pas approuver', async () => {
    const { queueClientEmail, approveOutboundEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail(base);
    const r = await approveOutboundEmail(approvalId!, 'tenant-b', 'user-b');
    expect(r.ok).toBe(false);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('un email expire n est jamais envoye', async () => {
    const { queueClientEmail, approveOutboundEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail({ ...base, expiresAt: new Date(Date.now() - 1000) });
    const r = await approveOutboundEmail(approvalId!, 'tenant-a', 'user-a');
    expect(r).toMatchObject({ ok: false, reason: 'EXPIRED' });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('un email rejete n est jamais envoye', async () => {
    const { queueClientEmail, approveOutboundEmail, rejectOutboundEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail(base);
    expect(await rejectOutboundEmail(approvalId!, 'tenant-a', 'user-a', 'non')).toBe(true);
    const r = await approveOutboundEmail(approvalId!, 'tenant-a', 'user-a');
    expect(r.ok).toBe(false);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('marque FAILED si l envoi echoue', async () => {
    sendEmailMock.mockResolvedValue({ success: false, error: 'smtp' });
    const { queueClientEmail, approveOutboundEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail(base);
    const r = await approveOutboundEmail(approvalId!, 'tenant-a', 'user-a');
    expect(r.ok).toBe(false);
    expect(store[0].status).toBe('FAILED');
  });
});

describe('routes /api/outbound-emails', () => {
  it('GET refuse sans session et pour le role CLIENT', async () => {
    const route = await import('@/app/api/outbound-emails/route');
    expect((await route.GET(new NextRequest('http://localhost/api/outbound-emails'))).status).toBe(401);
    sessionMock.mockResolvedValue({ user: { id: 'c', tenantId: 'tenant-a', role: 'CLIENT' } });
    expect((await route.GET(new NextRequest('http://localhost/api/outbound-emails'))).status).toBe(403);
  });

  it('approve refuse sans session et n envoie rien', async () => {
    const route = await import('@/app/api/outbound-emails/[id]/approve/route');
    const res = await route.POST(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ id: 'id-1' }) });
    expect(res.status).toBe(401);
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it('approve envoie pour un avocat du bon cabinet', async () => {
    const { queueClientEmail } = await import('@/lib/email/outbound-approval');
    const { approvalId } = await queueClientEmail(base);
    sessionMock.mockResolvedValue(lawyerA);
    const route = await import('@/app/api/outbound-emails/[id]/approve/route');
    const res = await route.POST(new NextRequest('http://localhost/x', { method: 'POST' }), { params: Promise.resolve({ id: approvalId! }) });
    expect(res.status).toBe(200);
    expect(sendEmailMock).toHaveBeenCalledTimes(1);
  });
});

/**
 * Garde-fou : tout module qui peut envoyer un email doit etre dans cette liste.
 * Un nouvel envoi automatique vers un client doit passer par queueClientEmail.
 */
describe('garde-fou : points d envoi d email', () => {
  const ALLOWED = new Set([
    'lib/email/email-service.ts', // transport
    'lib/email/outbound-approval.ts', // envoi apres approbation
    'app/api/emails/send/route.ts', // avocat connecte
    'app/api/notifications/client-update/route.ts', // utilisateur connecte
    'app/api/multichannel/messages/route.ts', // utilisateur connecte, journalise
    'app/api/dossiers/[id]/invite/route.ts', // membre du cabinet connecte (role verifie)
    'app/api/dossiers/quick-invite/route.ts', // invitation : avocat connecte (role verifie), envoi sur son clic, lien renvoye si echec
    'lib/cron/deadline-alerts.ts', // interne : alerte d'echeance a l'avocat responsable, aucun client destinataire
    'app/api/cron/trial-expiry/route.ts', // interne (proprietaires de cabinet)
    'app/api/cron/deadline-email-alerts/route.ts', // interne
    'app/api/webhooks/stripe/route.ts', // alerte interne facturation
    'lib/auth/email-verification.ts', // verification de compte
    'lib/services/saas-provisioning.ts', // bienvenue nouveau compte
  ].map((p) => p.split('/').join(sep)));

  const SEND_PATTERN = /email-service'|new Resend\(|from 'resend'|import\('resend'\)|nodemailer|emails\.send\(|sgMail/;

  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (name === '__tests__' || name === 'node_modules') continue;
        walk(full, out);
      } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) {
        out.push(full);
      }
    }
    return out;
  }

  it('aucun module non liste n envoie d email directement', () => {
    const root = join(process.cwd(), 'src');
    const offenders = walk(root)
      .filter((f) => SEND_PATTERN.test(readFileSync(f, 'utf8')))
      .map((f) => relative(root, f))
      .filter((rel) => !ALLOWED.has(rel));
    expect(offenders).toEqual([]);
  }, 60_000);
});
