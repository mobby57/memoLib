/**
 * API Cron pour vérifier les alertes de coûts
 * Appeler quotidiennement via Vercel Cron ou externe
 *
 * Vercel Cron config (vercel.json):
 * {
 *   "crons": [{
 *     "path": "/api/cron/cost-alerts",
 *     "schedule": "0 8 * * *"
 *   }]
 * }
 */

import { NextRequest, NextResponse } from 'next/server';
import { runCostAlertCheck } from '@/lib/billing/cost-alerts';
import { cronAuthError } from '@/lib/cron/auth';
import { logger } from '@/lib/logger';

export async function GET(request: NextRequest) {
  const denied = cronAuthError(request);
  if (denied) return denied;

  try {
    logger.info('Exécution cron cost-alerts', { job: 'cost-alerts' });

    const result = await runCostAlertCheck();

    return NextResponse.json({
      success: true,
      message: 'Check des alertes terminé',
      ...result,
      executedAt: new Date().toISOString(),
    });
  } catch (error) {
    logger.error('Erreur cron cost-alerts', error instanceof Error ? error : undefined, {
      job: 'cost-alerts',
    });

    return NextResponse.json(
      {
        error: 'Erreur lors du check des alertes',
      },
      { status: 500 }
    );
  }
}

// Permettre aussi POST pour les appels manuels
export async function POST(request: NextRequest) {
  return GET(request);
}
