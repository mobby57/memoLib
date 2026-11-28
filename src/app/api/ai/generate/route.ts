/**
 * API Route: AI Document Generation
 *
 * Proxies generation requests to the Python AI service.
 * Réservé aux utilisateurs authentifiés rattachés à un cabinet.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import { logger } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';

const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
const MAX_BODY_BYTES = 100_000;

export async function POST(request: NextRequest) {
  const session = await getServerSessionCompat();
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const tenantId = (session.user as typeof session.user & { tenantId?: string }).tenantId;
  if (!tenantId) {
    return NextResponse.json({ error: 'Tenant requis' }, { status: 403 });
  }

  const rateLimit = await checkRateLimit(`ai-generate:${tenantId}`, 'ai');
  if (!rateLimit.success) {
    return NextResponse.json({ error: 'Trop de demandes. Réessayez plus tard.' }, { status: 429 });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'Requête trop volumineuse' }, { status: 413 });
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'JSON invalide' }, { status: 400 });
  }

  try {
    const response = await fetch(`${AI_SERVICE_URL}/api/generation/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ detail: 'AI service error' }));
      return NextResponse.json(
        { error: error.detail || 'Generation failed' },
        { status: response.status }
      );
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    logger.error('AI Generation error:', { error, tenantId });
    return NextResponse.json({ error: 'Failed to connect to AI service' }, { status: 503 });
  }
}
