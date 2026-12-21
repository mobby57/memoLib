import { beforeEach, describe, expect, it, vi } from 'vitest';

// Base simulee : une table ChannelAuditLog en memoire, et une table AuditLog qui ne doit jamais etre touchee.
const db = vi.hoisted(() => {
  const rows: any[] = [];
  return {
    rows,
    channelAuditLog: {
      findFirst: vi.fn(async () => (rows.length ? { hash: rows[rows.length - 1].hash } : null)),
      create: vi.fn(async ({ data }: any) => {
        // Simule JSONB : les cles d'un objet ressortent dans un autre ordre.
        const reordered = Object.fromEntries(Object.entries(data.details ?? {}).reverse());
        const row = { ...data, details: reordered };
        rows.push(row);
        return row;
      }),
      findMany: vi.fn(async () => rows.map((r) => ({ ...r }))),
    },
    auditLog: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
  };
});

vi.mock('@/lib/prisma', () => ({ prisma: db }));

import { AuditService, canonicalJson } from '@/lib/multichannel/audit-service';

describe('auditService.log : ecriture dans ChannelAuditLog', () => {
  beforeEach(() => {
    db.rows.length = 0;
    vi.clearAllMocks();
  });

  it('ecrit dans ChannelAuditLog et jamais dans AuditLog', async () => {
    const svc = new AuditService();
    await svc.log({
      action: 'MESSAGE_SENT',
      channel: 'EMAIL',
      actorType: 'USER',
      actorId: 'u1',
      resourceType: 'MESSAGE',
      resourceId: 'new',
      tenantId: 'tenant-a',
      clientId: 'client-1',
      details: { recipient: 'c@example.test' },
    });
    expect(db.channelAuditLog.create).toHaveBeenCalledTimes(1);
    expect(db.auditLog.create).not.toHaveBeenCalled();
    expect(db.channelAuditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'MESSAGE_SENT',
      channel: 'EMAIL',
      actorType: 'USER',
      tenantId: 'tenant-a',
      clientId: 'client-1',
      resourceType: 'MESSAGE',
      details: { recipient: 'c@example.test' },
    });
  });

  it('accepte un evenement sans tenant (webhook entrant)', async () => {
    const svc = new AuditService();
    await svc.log({ action: 'WEBHOOK_SIGNATURE_INVALID', resourceType: 'WEBHOOK', resourceId: 'sms' });
    const data = db.channelAuditLog.create.mock.calls[0][0].data;
    expect(data.tenantId).toBeUndefined();
    expect(data.actorType).toBe('SYSTEM');
    expect(data.details).toEqual({});
  });

  it('chaine les hash : previousHash = hash de l entree precedente', async () => {
    const svc = new AuditService();
    await svc.log({ action: 'A', resourceType: 'X', resourceId: '1' });
    await svc.log({ action: 'B', resourceType: 'X', resourceId: '2' });
    expect(db.rows[0].previousHash).toBe('');
    expect(db.rows[1].previousHash).toBe(db.rows[0].hash);
    expect(db.rows[0].hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('verifyIntegrity valide une chaine relue avec des cles JSON reordonnees', async () => {
    const svc = new AuditService();
    await svc.log({ action: 'A', resourceType: 'X', resourceId: '1', details: { b: 1, a: 2, nested: { z: 1, y: 2 } } });
    await svc.log({ action: 'B', resourceType: 'X', resourceId: '2', details: { k: 'v', c: [1, 2] } });
    const result = await svc.verifyIntegrity();
    expect(result).toMatchObject({ valid: true, totalEntries: 2, invalidEntries: [] });
    expect(result.brokenChainAt).toBeUndefined();
  });

  it('verifyIntegrity detecte une entree modifiee', async () => {
    const svc = new AuditService();
    await svc.log({ action: 'A', resourceType: 'X', resourceId: '1', details: { montant: 10 } });
    await svc.log({ action: 'B', resourceType: 'X', resourceId: '2' });
    db.rows[0].details = { montant: 99 };
    const result = await svc.verifyIntegrity();
    expect(result.valid).toBe(false);
    expect(result.invalidEntries).toContain(db.rows[0].id);
  });

  it('verifyIntegrity detecte une entree supprimee (chaine rompue)', async () => {
    const svc = new AuditService();
    await svc.log({ action: 'A', resourceType: 'X', resourceId: '1' });
    await svc.log({ action: 'B', resourceType: 'X', resourceId: '2' });
    await svc.log({ action: 'C', resourceType: 'X', resourceId: '3' });
    const removedNextId = db.rows[2].id;
    db.rows.splice(1, 1);
    const result = await svc.verifyIntegrity();
    expect(result.valid).toBe(false);
    expect(result.brokenChainAt).toBe(removedNextId);
  });
});

describe('canonicalJson', () => {
  it('ne depend pas de l ordre des cles', () => {
    expect(canonicalJson({ b: 1, a: { d: 1, c: 2 } })).toBe(canonicalJson({ a: { c: 2, d: 1 }, b: 1 }));
  });

  it('omet undefined et serialise les dates en ISO', () => {
    expect(canonicalJson({ a: undefined, d: new Date('2026-01-01T00:00:00.000Z') })).toBe(
      '{"d":"2026-01-01T00:00:00.000Z"}'
    );
  });
});
