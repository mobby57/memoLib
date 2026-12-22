import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkDeadlineAlerts: vi.fn(),
  runEscalation: vi.fn(),
  logError: vi.fn(),
}));

vi.mock('@/lib/cron/deadline-alerts', () => ({ checkDeadlineAlerts: mocks.checkDeadlineAlerts }));
vi.mock('@/lib/cron/escalation.service', () => ({ runEscalation: mocks.runEscalation }));
vi.mock('@/lib/logger', () => ({ logger: { error: mocks.logError, warn: vi.fn(), info: vi.fn() } }));

import { NextRequest } from 'next/server';
import { cronAuthError, isAuthorizedCronRequest } from '@/lib/cron/auth';
import { POST as deadlineAlertsPOST, GET as deadlineAlertsGET } from '@/app/api/cron/deadline-alerts/route';
import { POST as escalationPOST } from '@/app/api/cron/escalation/route';

const SECRET = 'test-cron-secret-0123456789';

function req(path: string, headers: Record<string, string> = {}, method = 'POST') {
  return new NextRequest(`https://memolib.test${path}`, { method, headers });
}

describe('authentification des routes cron', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('CRON_SECRET', SECRET);
    vi.stubEnv('NODE_ENV', 'production');
    mocks.checkDeadlineAlerts.mockResolvedValue({ checked: 0 });
    mocks.runEscalation.mockResolvedValue({ escalated: 0 });
  });

  afterEach(() => vi.unstubAllEnvs());

  describe('isAuthorizedCronRequest', () => {
    it('accepte le bon Bearer', () => {
      expect(isAuthorizedCronRequest(req('/x', { authorization: `Bearer ${SECRET}` }))).toBe(true);
    });

    it('refuse un Bearer faux, y compris de même longueur', () => {
      expect(isAuthorizedCronRequest(req('/x', { authorization: 'Bearer faux' }))).toBe(false);
      const sameLength = 'x'.repeat(SECRET.length);
      expect(isAuthorizedCronRequest(req('/x', { authorization: `Bearer ${sameLength}` }))).toBe(false);
    });

    it('refuse le secret sans le préfixe Bearer', () => {
      expect(isAuthorizedCronRequest(req('/x', { authorization: SECRET }))).toBe(false);
    });

    it('refuse un en-tête x-vercel-cron seul', () => {
      expect(isAuthorizedCronRequest(req('/x', { 'x-vercel-cron': '1' }))).toBe(false);
    });

    it('refuse le secret passé dans l’URL', () => {
      expect(isAuthorizedCronRequest(req(`/x?token=${SECRET}`))).toBe(false);
    });

    it('refuse tout si CRON_SECRET n’est pas configuré, même un Bearer vide', () => {
      vi.stubEnv('CRON_SECRET', '');
      expect(isAuthorizedCronRequest(req('/x', { authorization: 'Bearer ' }))).toBe(false);
    });
  });

  describe('cronAuthError', () => {
    it('répond 401 si CRON_SECRET n’est pas configuré, sans révéler la configuration', async () => {
      vi.stubEnv('CRON_SECRET', '');
      const response = cronAuthError(req('/x', { authorization: 'Bearer ' }));
      expect(response?.status).toBe(401);
      expect(JSON.stringify(await response?.json())).not.toContain('CRON_SECRET');
    });

    it('ne contourne plus l’authentification en développement', () => {
      vi.stubEnv('NODE_ENV', 'development');
      expect(cronAuthError(req('/x'))?.status).toBe(401);
    });

    it('renvoie null pour une requête autorisée', () => {
      expect(cronAuthError(req('/x', { authorization: `Bearer ${SECRET}` }))).toBeNull();
    });
  });

  describe('route deadline-alerts', () => {
    it('refuse x-vercel-cron forgé (faille corrigée)', async () => {
      const response = await deadlineAlertsPOST(req('/api/cron/deadline-alerts', { 'x-vercel-cron': '1' }));
      expect(response.status).toBe(401);
      expect(mocks.checkDeadlineAlerts).not.toHaveBeenCalled();
    });

    it('refuse ?token=', async () => {
      const response = await deadlineAlertsGET(req(`/api/cron/deadline-alerts?token=${SECRET}`, {}, 'GET'));
      expect(response.status).toBe(401);
      expect(mocks.checkDeadlineAlerts).not.toHaveBeenCalled();
    });

    it('exécute la tâche avec le bon Bearer (appel de daily-crons.yml)', async () => {
      const response = await deadlineAlertsPOST(
        req('/api/cron/deadline-alerts', { authorization: `Bearer ${SECRET}` })
      );
      expect(response.status).toBe(200);
      expect(mocks.checkDeadlineAlerts).toHaveBeenCalledTimes(1);
    });

    it('ne renvoie pas le message d’erreur interne au client', async () => {
      mocks.checkDeadlineAlerts.mockRejectedValue(new Error('connexion db://secret-host refusée'));
      const response = await deadlineAlertsPOST(
        req('/api/cron/deadline-alerts', { authorization: `Bearer ${SECRET}` })
      );
      expect(response.status).toBe(500);
      expect(JSON.stringify(await response.json())).not.toContain('secret-host');
    });
  });

  describe('route escalation', () => {
    it('refuse x-vercel-cron forgé (faille corrigée)', async () => {
      const response = await escalationPOST(req('/api/cron/escalation', { 'x-vercel-cron': '1' }));
      expect(response.status).toBe(401);
      expect(mocks.runEscalation).not.toHaveBeenCalled();
    });

    it('exécute la tâche avec le bon Bearer', async () => {
      const response = await escalationPOST(req('/api/cron/escalation', { authorization: `Bearer ${SECRET}` }));
      expect(response.status).toBe(200);
      expect(mocks.runEscalation).toHaveBeenCalledTimes(1);
    });

    it('ne renvoie pas le message d’erreur interne au client', async () => {
      mocks.runEscalation.mockRejectedValue(new Error('détail interne sensible'));
      const response = await escalationPOST(req('/api/cron/escalation', { authorization: `Bearer ${SECRET}` }));
      expect(response.status).toBe(500);
      expect(JSON.stringify(await response.json())).not.toContain('détail interne');
    });
  });
});
