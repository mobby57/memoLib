import { NextRequest, NextResponse } from 'next/server';
import { runMonitors } from '@/lib/workflows/monitors';
import { cronAuthError } from '@/lib/cron/auth';
import { logger } from '@/lib/logger';

/**
 *  API Cron: Execution periodique des moniteurs
 *
 * a appeler toutes les 15 minutes via un cron job
 */

export async function GET(request: NextRequest) {
  const denied = cronAuthError(request);
  if (denied) return denied;

  try {
    logger.info('Exécution cron: moniteurs de workflows', { job: 'workflows' });

    // Executer les moniteurs
    await runMonitors();

    return NextResponse.json({
      success: true,
      timestamp: new Date().toISOString(),
      message: 'Moniteurs executes avec succes',
    });
  } catch (error) {
    logger.error('Erreur exécution cron workflows', error instanceof Error ? error : undefined, {
      job: 'workflows',
    });
    return NextResponse.json(
      { error: "Erreur lors de l'execution des moniteurs" },
      { status: 500 }
    );
  }
}
