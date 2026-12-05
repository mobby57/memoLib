import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { buildDossierPdfPack, pdfSafe, type PackDocument } from '@/lib/dossiers/pdf-pack';

async function makePdf(pages: number): Promise<Uint8Array> {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([300, 300]);
  return d.save();
}

// PNG 1x1 valide
const PNG_1X1 = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  )
);

const doc = (over: Partial<PackDocument> & { id: string }): PackDocument => ({
  name: `${over.id}.pdf`,
  mimeType: 'application/pdf',
  category: null,
  antivirusStatus: 'CLEAN',
  load: async () => makePdf(1),
  ...over,
});

const dossier = { numero: 'DOS-2026-00001', objet: 'Titre de sejour', clientName: 'Jean Dupont' };

describe('buildDossierPdfPack', () => {
  it('fusionne PDF et images, avec page de garde et sommaire', async () => {
    const res = await buildDossierPdfPack({
      dossier,
      missingPieces: [],
      documents: [
        doc({ id: 'a', load: async () => makePdf(2) }),
        doc({ id: 'b', mimeType: 'image/png', name: 'scan.png', load: async () => PNG_1X1 }),
        doc({ id: 'c', load: async () => makePdf(3) }),
      ],
    });
    expect(res.included.map((d) => [d.id, d.firstPage, d.pages])).toEqual([
      ['a', 2, 2],
      ['b', 4, 1],
      ['c', 5, 3],
    ]);
    expect(res.totalPages).toBe(1 + 2 + 1 + 3);
    const out = await PDFDocument.load(res.bytes);
    expect(out.getPageCount()).toBe(res.totalPages);
    expect(Buffer.from(res.bytes.slice(0, 5)).toString()).toBe('%PDF-');
  });

  it('exclut les documents non propres, infectes ou non fusionnables, sans les perdre de vue', async () => {
    const res = await buildDossierPdfPack({
      dossier,
      missingPieces: ['Passeport'],
      documents: [
        doc({ id: 'ok' }),
        doc({ id: 'virus', antivirusStatus: 'INFECTED' }),
        doc({ id: 'pending', antivirusStatus: null }),
        doc({ id: 'word', mimeType: 'application/msword', load: async () => new Uint8Array([1, 2, 3]) }),
        doc({ id: 'broken', load: async () => new Uint8Array([1, 2, 3]) }),
        doc({ id: 'gone', load: async () => { throw new Error('ENOENT'); } }),
      ],
    });
    expect(res.included.map((d) => d.id)).toEqual(['ok']);
    const reasons = Object.fromEntries(res.excluded.map((e) => [e.id, e.reason]));
    expect(reasons.virus).toMatch(/antivirus/);
    expect(reasons.pending).toMatch(/antivirus/);
    expect(reasons.word).toMatch(/format/);
    expect(reasons.broken).toMatch(/corrompu|protege/);
    expect(reasons.gone).toMatch(/introuvable/);
  });

  it('un document infecte n est jamais lu', async () => {
    let loaded = false;
    await buildDossierPdfPack({
      dossier,
      missingPieces: [],
      documents: [doc({ id: 'v', antivirusStatus: 'INFECTED', load: async () => { loaded = true; return makePdf(1); } }), doc({ id: 'ok' })],
    });
    expect(loaded).toBe(false);
  });

  it('produit un PDF valide meme si la page de garde tient sur plusieurs pages', async () => {
    const many = Array.from({ length: 70 }, (_, i) => doc({ id: `d${i}`, name: `Piece numero ${i}.pdf` }));
    const res = await buildDossierPdfPack({
      dossier,
      missingPieces: Array.from({ length: 10 }, (_, i) => `Piece manquante ${i}`),
      documents: many,
    });
    expect(res.included).toHaveLength(70);
    expect(res.included[0].firstPage).toBeGreaterThan(2);
    const out = await PDFDocument.load(res.bytes);
    expect(out.getPageCount()).toBe(res.totalPages);
  });

  it('accepte accents, caracteres hors WinAnsi et noms tres longs', async () => {
    const res = await buildDossierPdfPack({
      dossier: { numero: 'DOS-É', objet: 'Récépissé 中文 \u{1F600}', clientName: 'Zoë Çelik' },
      missingPieces: ['Acte de naissance traduit'],
      documents: [doc({ id: 'x', name: `${'é'.repeat(300)}.pdf` })],
    });
    expect(res.included).toHaveLength(1);
  });
});

describe('pdfSafe', () => {
  it('remplace les caracteres non encodables par ?', () => {
    expect(pdfSafe('Récépissé 中')).toBe('Récépissé ?');
    expect(pdfSafe('a\nb')).toBe('a b');
  });
});
