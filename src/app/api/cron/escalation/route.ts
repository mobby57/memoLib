import { NextRequest, NextResponse } from 'next/server';
import { runEscalation } from '@/lib/cron/escalation.service';
import { cronAuthError } from '@/lib/cron/auth';
import { logger } from '@/lib/logger';

async function handleCron(request: NextRequest) {
  const denied = cronAuthError(request);
  if (denied) return denied;

  try {
    const result = await runEscalation();
    return NextResponse.json({ success: true, stats: result });
  } catch (error) {
    logger.error('Erreur cron escalation', error instanceof Error ? error : undefined, { job: 'escalation' });
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 });
  }
}

export const GET = handleCron;
export const POST = handleCron;
