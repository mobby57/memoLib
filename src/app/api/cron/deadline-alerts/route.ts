import { NextRequest, NextResponse } from 'next/server';
import { checkDeadlineAlerts } from '@/lib/cron/deadline-alerts';
import { cronAuthError } from '@/lib/cron/auth';
import { logger } from '@/lib/logger';

async function handleCron(request: NextRequest) {
  const denied = cronAuthError(request);
  if (denied) return denied;

  try {
    const result = await checkDeadlineAlerts();

    return NextResponse.json({
      success: true,
      message: 'Alertes vérifiées',
      stats: result,
    });
  } catch (error) {
    logger.error('Erreur cron deadline-alerts', error instanceof Error ? error : undefined, {
      job: 'deadline-alerts',
    });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export const GET = handleCron;
export const POST = handleCron;
