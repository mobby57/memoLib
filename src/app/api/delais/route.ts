import { NextResponse } from 'next/server';

/**
 * Route retiree : elle s'appuyait sur des modeles Prisma (`delai`, `evenement`) qui n'existent plus
 * dans le schema, et dupliquait `/api/legal-deadlines` (table LegalDeadline, avec rappels et alertes).
 * Utiliser `/api/legal-deadlines`.
 */
const gone = () =>
  NextResponse.json(
    {
      error: 'Cette route n\'est plus disponible. Utilisez /api/legal-deadlines.',
      replacement: '/api/legal-deadlines',
    },
    { status: 410 }
  );

export const GET = gone;
export const POST = gone;
export const PATCH = gone;
export const DELETE = gone;
