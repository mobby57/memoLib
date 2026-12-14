import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const sessionMock = vi.fn();
vi.mock('@/lib/auth/getServerSessionCompat', () => ({
  getServerSessionCompat: () => sessionMock(),
}));

const tx = {
  dossier: { findFirst: vi.fn() },
  auditLog: { create: vi.fn() },
};
vi.mock('@/lib/prisma', () => ({
  withTenantContextTransaction: async (_tenantId: string, fn: (t: typeof tx) => unknown) => fn(tx),
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

const readBytes = vi.fn();
vi.mock('@/lib/security/document-storage', () => ({
  readDocumentBytes: (...a: unknown[]) => readBytes(...a),
}));

const call = async (url = 'http://localhost/api/dossiers/d1/dossier-pdf') => {
  const route = await import('@/app/api/dossiers/[id]/dossier-pdf/route');
  return route.GET(new NextRequest(url), { params: Promise.resolve({ id: 'd1' }) });
};

const lawyer = { user: { id: 'u1', tenantId: 'tenant-a', role: 'AVOCAT', email: 'a@cabinet.fr' } };
const pdfBytes = async () => Buffer.from(await (async () => { const d = await PDFDocument.create(); d.addPage([200, 200]); return d.save(); })());

const dossierRow = (docs: any[], missing: string[] = []) => ({
  numero: 'DOS-1',
  objet: 'Objet',
  Client: { firstName: 'Jean', lastName: 'Dupont' },
  checklistItems: missing.map((label) => ({ label })),
  Document: docs,
});
const docRow = (id: string, over: Record<string, unknown> = {}) => ({
  id, originalName: `${id}.pdf`, filename: `${id}.pdf`, mimeType: 'application/pdf',
  category: null, antivirusStatus: 'CLEAN', storageKey: `key-${id}`, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.mockResolvedValue(lawyer);
  readBytes.mockImplementation(async () => pdfBytes());
  tx.auditLog.create.mockResolvedValue({});
});

describe('GET /api/dossiers/[id]/dossier-pdf', () => {
  it('refuse sans session (401) et ne lit aucun fichier', async () => {
    sessionMock.mockResolvedValue(null);
    expect((await call()).status).toBe(401);
    expect(readBytes).not.toHaveBeenCalled();
  });

  it('refuse le role CLIENT (403)', async () => {
    sessionMock.mockResolvedValue({ user: { id: 'c', tenantId: 'tenant-a', role: 'CLIENT' } });
    expect((await call()).status).toBe(403);
    expect(tx.dossier.findFirst).not.toHaveBeenCalled();
  });

  it('cherche le dossier dans le cabinet de la session (404 pour un autre cabinet)', async () => {
    tx.dossier.findFirst.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(404);
    expect(tx.dossier.findFirst.mock.calls[0][0].where).toEqual({ id: 'd1', tenantId: 'tenant-a' });
    expect(tx.dossier.findFirst.mock.calls[0][0].select.Document.where).toEqual({ tenantId: 'tenant-a' });
  });

  it('renvoie un PDF, trace l export et indique si le dossier est complet', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('a'), docRow('b')]));
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('x-pack-complete')).toBe('true');
    expect(res.headers.get('cache-control')).toContain('no-store');
    const out = await PDFDocument.load(new Uint8Array(await res.arrayBuffer()));
    expect(out.getPageCount()).toBe(3); // garde + 2 documents
    const audit = tx.auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({ tenantId: 'tenant-a', userId: 'u1', action: 'EXPORT', entityType: 'DOSSIER_PDF_PACK', entityId: 'd1' });
    expect(JSON.parse(audit.newValue).included).toEqual(['a', 'b']);
  });

  it('un dossier incomplet reste exportable et le signale', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('a')], ['Passeport']));
    const res = await call();
    expect(res.status).toBe(200);
    expect(res.headers.get('x-pack-complete')).toBe('false');
  });

  it('documentIds restreint la selection aux documents du dossier', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('a'), docRow('b')]));
    const res = await call('http://localhost/api/dossiers/d1/dossier-pdf?documentIds=b,autre-cabinet');
    expect(res.status).toBe(200);
    expect(readBytes).toHaveBeenCalledTimes(1);
    expect(readBytes).toHaveBeenCalledWith('key-b');
  });

  it('n inclut jamais un document infecte', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('a'), docRow('v', { antivirusStatus: 'INFECTED' })]));
    const res = await call();
    expect(res.status).toBe(200);
    expect(readBytes).toHaveBeenCalledTimes(1);
    expect(res.headers.get('x-pack-excluded')).toBe('1');
  });

  it('422 si aucun document n est fusionnable', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('v', { antivirusStatus: 'INFECTED' })]));
    expect((await call()).status).toBe(422);
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('echec du journal d audit : aucun PDF n est livre (503)', async () => {
    tx.dossier.findFirst.mockResolvedValue(dossierRow([docRow('a')]));
    tx.auditLog.create.mockRejectedValue(new Error('db'));
    const res = await call();
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).not.toBe('application/pdf');
  });
});
