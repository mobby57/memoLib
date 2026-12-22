import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  create: vi.fn(),
  findFirstDeadline: vi.fn(),
  update: vi.fn(),
  findFirstDossier: vi.fn(),
}));

vi.mock('@/lib/auth/getServerSessionCompat', () => ({ getServerSessionCompat: mocks.session }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/prisma', () => ({
  __esModule: true,
  default: {
    dossier: { findFirst: mocks.findFirstDossier },
    legalDeadline: {
      findMany: mocks.findMany,
      count: mocks.count,
      create: mocks.create,
      findFirst: mocks.findFirstDeadline,
      update: mocks.update,
    },
  },
}));

import { GET, PATCH, POST } from '@/app/api/legal-deadlines/route';

const lawyer = { user: { id: 'user-1', tenantId: 'tenant-a', role: 'LAWYER' } };

function req(method: string, body?: unknown, query = '') {
  return new NextRequest(`http://localhost/api/legal-deadlines${query}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const validCreate = {
  dossierId: 'dossier-1',
  clientId: 'client-1',
  type: 'OQTF',
  label: 'Recours OQTF',
  referenceDate: '2026-01-15',
};

describe('/api/legal-deadlines', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.mockResolvedValue(lawyer);
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(0);
    mocks.findFirstDossier.mockResolvedValue({ id: 'dossier-1' });
    mocks.create.mockImplementation(async ({ data }: any) => data);
    mocks.findFirstDeadline.mockResolvedValue({ id: 'dl-1' });
    mocks.update.mockImplementation(async ({ data }: any) => ({ id: 'dl-1', ...data }));
  });

  describe('acces', () => {
    it('refuse sans session (401)', async () => {
      mocks.session.mockResolvedValue(null);
      expect((await GET(req('GET'))).status).toBe(401);
    });

    it('refuse une session sans identifiant utilisateur (401)', async () => {
      mocks.session.mockResolvedValue({ user: { tenantId: 'tenant-a', role: 'LAWYER' } });
      expect((await GET(req('GET'))).status).toBe(401);
    });

    it('refuse une session sans tenant (403)', async () => {
      mocks.session.mockResolvedValue({ user: { id: 'u', role: 'LAWYER' } });
      expect((await GET(req('GET'))).status).toBe(403);
      expect(mocks.findMany).not.toHaveBeenCalled();
    });

    it('refuse de lire un autre tenant (403)', async () => {
      const res = await GET(req('GET', undefined, '?tenantId=tenant-b'));
      expect(res.status).toBe(403);
      expect(mocks.findMany).not.toHaveBeenCalled();
    });

    it('un SUPER_ADMIN peut cibler un tenant', async () => {
      mocks.session.mockResolvedValue({ user: { id: 'root', role: 'SUPER_ADMIN' } });
      const res = await GET(req('GET', undefined, '?tenantId=tenant-b'));
      expect(res.status).toBe(200);
      expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-b' });
    });
  });

  describe('GET', () => {
    it('filtre sur le tenant de la session et adapte la forme de reponse', async () => {
      mocks.findMany.mockResolvedValue([
        {
          id: 'dl-1',
          type: 'OQTF',
          Dossier: { numero: 'D-1', Client: { firstName: 'A', lastName: 'B' } },
          DeadlineAlert: [{ id: 'al-1' }],
        },
      ]);
      mocks.count.mockResolvedValue(1);
      const res = await GET(req('GET'));
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-a' });
      expect(json.deadlines[0]).toMatchObject({
        id: 'dl-1',
        dossier: { numero: 'D-1', client: { firstName: 'A', lastName: 'B' } },
        alerts: [{ id: 'al-1' }],
      });
      expect(json).toMatchObject({ total: 1, hasMore: false });
    });

    it('plafonne la pagination a 100 et ignore un statut inconnu', async () => {
      await GET(req('GET', undefined, '?limit=5000&status=NIMPORTE'));
      const args = mocks.findMany.mock.calls[0][0];
      expect(args.take).toBe(100);
      expect(args.where.status).toBeUndefined();
    });

    it('applique un statut valide', async () => {
      await GET(req('GET', undefined, '?status=URGENT'));
      expect(mocks.findMany.mock.calls[0][0].where).toMatchObject({ tenantId: 'tenant-a', status: 'URGENT' });
    });
  });

  describe('POST', () => {
    it('refuse un role non autorise (403)', async () => {
      mocks.session.mockResolvedValue({ user: { id: 'u', tenantId: 'tenant-a', role: 'CLIENT' } });
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(403);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('refuse un payload invalide (400)', async () => {
      const res = await POST(req('POST', { ...validCreate, type: 'INCONNU' }));
      expect(res.status).toBe(400);
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('renvoie 409 si une echeance active du meme type existe deja (P2002)', async () => {
      mocks.create.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['dossierId', 'type'] } }),
      );
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('DEADLINE_ACTIVE_DUPLICATE');
    });

    it('laisse en 500 un P2002 sur une autre contrainte que (dossierId, type)', async () => {
      mocks.create.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['id'] } }),
      );
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(500);
    });

    it('laisse en 500 un P2002 sans meta.target', async () => {
      mocks.create.mockRejectedValue(Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }));
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(500);
    });

    it('laisse en 500 une erreur Prisma autre que P2002 (P2003)', async () => {
      mocks.create.mockRejectedValue(Object.assign(new Error('Foreign key constraint failed'), { code: 'P2003' }));
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(500);
    });

    it('refuse un dossier hors tenant ou client non rattache (404)', async () => {
      mocks.findFirstDossier.mockResolvedValue(null);
      const res = await POST(req('POST', validCreate));
      expect(res.status).toBe(404);
      expect(mocks.findFirstDossier.mock.calls[0][0].where).toMatchObject({
        id: 'dossier-1',
        tenantId: 'tenant-a',
        clientId: 'client-1',
      });
      expect(mocks.create).not.toHaveBeenCalled();
    });

    it('cree l echeance avec le tenant de la session et le delai OQTF par defaut (30 jours)', async () => {
      const res = await POST(req('POST', { ...validCreate, tenantId: 'tenant-evil' }));
      expect(res.status).toBe(201);
      const data = mocks.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        tenantId: 'tenant-a',
        createdBy: 'user-1',
        dossierId: 'dossier-1',
        type: 'OQTF',
        legalDays: 30,
      });
      const expected = new Date('2026-01-15');
      expected.setDate(expected.getDate() + 30);
      expect(new Date(data.dueDate).getTime()).toBe(expected.getTime());
    });

    it('respecte un delai legal explicite', async () => {
      await POST(req('POST', { ...validCreate, type: 'CUSTOM', legalDays: 7 }));
      expect(mocks.create.mock.calls[0][0].data.legalDays).toBe(7);
    });

    // Constat de l'audit (docs/ROADMAP-VISION.md, critere 6) : aucune contrainte d'unicite
    // sur (dossierId, type). A activer quand la contrainte et la regle de doublon sont decidees.
    it.todo('refuse un doublon (dossierId, type) actif');
  });

  describe('PATCH', () => {
    it('refuse un role non autorise (403)', async () => {
      mocks.session.mockResolvedValue({ user: { id: 'u', tenantId: 'tenant-a', role: 'CLIENT' } });
      expect((await PATCH(req('PATCH', { deadlineId: 'dl-1', status: 'COMPLETED' }))).status).toBe(403);
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('refuse un statut inconnu (400)', async () => {
      expect((await PATCH(req('PATCH', { deadlineId: 'dl-1', status: 'FINI' }))).status).toBe(400);
    });

    it('ne touche pas l echeance d un autre tenant (404)', async () => {
      mocks.findFirstDeadline.mockResolvedValue(null);
      const res = await PATCH(req('PATCH', { deadlineId: 'dl-x', status: 'COMPLETED' }));
      expect(res.status).toBe(404);
      expect(mocks.findFirstDeadline.mock.calls[0][0].where).toMatchObject({ id: 'dl-x', tenantId: 'tenant-a' });
      expect(mocks.update).not.toHaveBeenCalled();
    });

    it('termine une echeance en enregistrant l auteur et la date', async () => {
      const res = await PATCH(req('PATCH', { deadlineId: 'dl-1', status: 'COMPLETED' }));
      expect(res.status).toBe(200);
      const data = mocks.update.mock.calls[0][0].data;
      expect(data).toMatchObject({ status: 'COMPLETED', completedBy: 'user-1' });
      expect(data.completedAt).toBeInstanceOf(Date);
    });

    it('renvoie 409 si la reactivation viole l unicite des echeances actives (P2002)', async () => {
      mocks.update.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002', meta: { target: ['dossierId', 'type'] } }),
      );
      const res = await PATCH(req('PATCH', { deadlineId: 'dl-1', status: 'PENDING' }));
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('DEADLINE_ACTIVE_DUPLICATE');
    });

    it('laisse en 500 une erreur Prisma autre que P2002 (P2003)', async () => {
      mocks.update.mockRejectedValue(Object.assign(new Error('Foreign key constraint failed'), { code: 'P2003' }));
      const res = await PATCH(req('PATCH', { deadlineId: 'dl-1', status: 'PENDING' }));
      expect(res.status).toBe(500);
    });
  });
});
