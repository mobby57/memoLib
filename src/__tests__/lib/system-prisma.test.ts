import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ctorCalls: Array<Record<string, unknown> | undefined> = [];

vi.mock('@prisma/client', () => ({
  PrismaClient: function PrismaClient(this: Record<string, unknown>, options?: Record<string, unknown>) {
    ctorCalls.push(options);
    this.$extends = () => this;
    this.$transaction = vi.fn();
    this.$executeRaw = vi.fn();
  },
}));
vi.mock('@/lib/security/encryption', () => ({ decryptData: vi.fn(), encryptData: vi.fn() }));

const saved = { ...process.env };

beforeEach(() => {
  vi.resetModules();
  ctorCalls.length = 0;
  delete (global as { prisma?: unknown }).prisma;
  delete (global as { systemPrisma?: unknown }).systemPrisma;
});
afterEach(() => {
  process.env = { ...saved };
});

describe('getSystemPrisma', () => {
  it('sans SYSTEM_DATABASE_URL : meme client que le client habituel, aucune connexion supplementaire', async () => {
    delete process.env.SYSTEM_DATABASE_URL;
    const mod = await import('@/lib/prisma');
    expect(mod.getSystemPrisma()).toBe(mod.prisma);
    expect(ctorCalls).toHaveLength(1); // le seul client habituel
  });

  it('avec SYSTEM_DATABASE_URL : connexion dediee sur cette URL, creee une seule fois', async () => {
    process.env.SYSTEM_DATABASE_URL = 'postgresql://memolib_system:x@db.example:5432/memolib';
    const mod = await import('@/lib/prisma');
    const a = mod.getSystemPrisma();
    const b = mod.getSystemPrisma();
    expect(a).toBe(b);
    expect(a).not.toBe(mod.prisma);
    const systemCalls = ctorCalls.filter((o) => o?.datasourceUrl);
    expect(systemCalls).toHaveLength(1);
    expect(systemCalls[0]?.datasourceUrl).toBe('postgresql://memolib_system:x@db.example:5432/memolib');
  });

  it('une valeur vide ou faite d espaces equivaut a une variable absente', async () => {
    process.env.SYSTEM_DATABASE_URL = '   ';
    const mod = await import('@/lib/prisma');
    expect(mod.getSystemPrisma()).toBe(mod.prisma);
  });
});
