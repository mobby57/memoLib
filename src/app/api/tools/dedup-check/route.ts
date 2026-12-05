import { NextResponse } from 'next/server';
import { getServerSessionCompat } from '@/lib/auth/getServerSessionCompat';
import {
  normalizeName,
  similarityRatio,
  sha256,
  identifyOrCreateClient,
  associateCase,
  ingestDocument,
} from '../../../../lib/dedup';
// Utilisation dynamique de l'adaptateur Prisma pour éviter les erreurs de type au build

const DEDUP_ROLES = new Set(['ADMIN', 'AVOCAT', 'ASSOCIE', 'COLLABORATEUR', 'SECRETAIRE']);
const MAX_DOC_BASE64_CHARS = 20 * 1024 * 1024; // ~15 Mo de contenu

export async function POST(request: Request) {
  try {
    const session = await getServerSessionCompat();
    if (!session?.user) {
      return NextResponse.json({ error: 'Non authentifie' }, { status: 401 });
    }
    if (!session.user.tenantId || !DEDUP_ROLES.has(session.user.role as string)) {
      return NextResponse.json({ error: 'Acces refuse' }, { status: 403 });
    }

    const body = await request.json();
    const {
      email,
      firstName,
      lastName,
      caseTitle,
      docName,
      docContentBase64,
      mode = 'dry-run',
      threshold = 0.8,
    } = body || {};

    if (!firstName || !lastName) {
      return NextResponse.json({ error: 'firstName and lastName are required' }, { status: 400 });
    }
    if (docContentBase64 && String(docContentBase64).length > MAX_DOC_BASE64_CHARS) {
      return NextResponse.json({ error: 'Document trop volumineux' }, { status: 413 });
    }

    // Dry-run analysis
    const normalized = normalizeName(String(firstName), String(lastName));
    const nameSimilarity = similarityRatio(normalized, normalized);
    const buf = docContentBase64 ? Buffer.from(String(docContentBase64), 'base64') : null;
    const docHash = buf ? sha256(buf) : null;

    if (mode === 'commit') {
      if (!caseTitle || !docName || !buf) {
        return NextResponse.json(
          { error: 'caseTitle, docName et docContentBase64 sont requis en mode commit' },
          { status: 400 }
        );
      }
      const repoModule: any = await import('../../../../lib/dedup.prisma');
      const repo = new repoModule.PrismaDedupRepository();
      const client = await identifyOrCreateClient(
        repo,
        email ?? null,
        String(firstName),
        String(lastName),
        Number(threshold)
      );
      const k = await associateCase(repo, client, String(caseTitle));
      const res = await ingestDocument(repo, k, String(docName), buf);
      return NextResponse.json({
        ok: true,
        mode,
        normalizedName: normalized,
        nameSimilarity,
        documentHash: docHash,
        clientId: client.id,
        caseId: k.id,
        documentId: res.doc.id,
        created: res.created,
      });
    }

    // Default: dry-run result
    return NextResponse.json({
      ok: true,
      mode: 'dry-run',
      normalizedName: normalized,
      nameSimilarity,
      documentHash: docHash,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Unexpected error' }, { status: 500 });
  }
}
