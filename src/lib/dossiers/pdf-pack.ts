/**
 * Dossier PDF unique : rassemble les documents disponibles d'un dossier dans un
 * seul PDF, precede d'une page de garde (sommaire, pieces manquantes, documents
 * exclus). Concu pour l'impression et l'envoi en un clic.
 *
 * Module pur : aucune dependance a la base ni au stockage (les octets sont
 * fournis par `load`). Les controles d'acces sont faits par la route appelante.
 */

import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';

export const PACK_MAX_DOCUMENTS = 100;
export const PACK_MAX_TOTAL_BYTES = 150 * 1024 * 1024;

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const LINE_HEIGHT = 16;
const LINES_PER_PAGE = 44;

export interface PackDocument {
  id: string;
  name: string;
  mimeType: string;
  category: string | null;
  antivirusStatus: string | null;
  load: () => Promise<Uint8Array>;
}

export interface PackInput {
  dossier: { numero: string; objet?: string | null; clientName: string };
  /** Libelles des pieces obligatoires encore manquantes. */
  missingPieces: string[];
  documents: PackDocument[];
  now?: Date;
}

export interface PackIncluded {
  id: string;
  name: string;
  firstPage: number;
  pages: number;
}
export interface PackExcluded {
  id: string;
  name: string;
  reason: string;
}
export interface PackResult {
  bytes: Uint8Array;
  included: PackIncluded[];
  excluded: PackExcluded[];
  totalPages: number;
}

/** Les polices standard PDF n'encodent que WinAnsi : tout le reste devient `?`. */
export function pdfSafe(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}...` : text;
}

function isPdf(mime: string, bytes: Uint8Array): boolean {
  if (mime === 'application/pdf') return true;
  // En-tete %PDF-
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

async function appendImagePage(out: PDFDocument, bytes: Uint8Array, mime: string): Promise<void> {
  const image = mime === 'image/png' ? await out.embedPng(bytes) : await out.embedJpg(bytes);
  const page = out.addPage(A4);
  const maxW = A4[0] - 2 * 28;
  const maxH = A4[1] - 2 * 28;
  const scale = Math.min(maxW / image.width, maxH / image.height, 1);
  const w = image.width * scale;
  const h = image.height * scale;
  page.drawImage(image, { x: (A4[0] - w) / 2, y: (A4[1] - h) / 2, width: w, height: h });
}

interface CoverLine {
  text: string;
  bold?: boolean;
  size?: number;
  gap?: boolean;
}

async function buildCover(lines: CoverLine[]): Promise<PDFDocument> {
  const cover = await PDFDocument.create();
  const regular = await cover.embedFont(StandardFonts.Helvetica);
  const bold = await cover.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = cover.addPage(A4);
  let y = A4[1] - MARGIN;
  let onPage = 0;

  const draw = (line: CoverLine, font: PDFFont) => {
    page.drawText(pdfSafe(line.text), {
      x: MARGIN,
      y,
      size: line.size ?? 10.5,
      font,
      color: rgb(0.1, 0.1, 0.1),
    });
  };

  for (const line of lines) {
    if (onPage >= LINES_PER_PAGE) {
      page = cover.addPage(A4);
      y = A4[1] - MARGIN;
      onPage = 0;
    }
    if (!line.gap) draw(line, line.bold ? bold : regular);
    y -= line.size && line.size > 12 ? line.size + 6 : LINE_HEIGHT;
    onPage++;
  }
  return cover;
}

/** Nombre de lignes de la page de garde : independant des numeros de pages. */
function coverLineCount(missing: number, included: number, excluded: number): number {
  const header = 7; // titre, client, objet, date, etat, bilan, espace
  const missingBlock = 2 + Math.max(missing, 1); // titre + lignes (ou « Aucune ») + espace
  const includedBlock = 1 + included; // titre « Sommaire » + lignes
  const excludedBlock = excluded > 0 ? 2 + excluded : 0; // espace + titre + lignes
  return header + missingBlock + includedBlock + excludedBlock;
}

export async function buildDossierPdfPack(input: PackInput): Promise<PackResult> {
  const now = input.now ?? new Date();
  const body = await PDFDocument.create();
  const included: Array<{ id: string; name: string; pages: number }> = [];
  const excluded: PackExcluded[] = [];

  let totalBytes = 0;
  const docs = input.documents.slice(0, PACK_MAX_DOCUMENTS);
  for (const skipped of input.documents.slice(PACK_MAX_DOCUMENTS)) {
    excluded.push({ id: skipped.id, name: skipped.name, reason: `limite de ${PACK_MAX_DOCUMENTS} documents atteinte` });
  }

  for (const doc of docs) {
    if (doc.antivirusStatus !== 'CLEAN') {
      excluded.push({
        id: doc.id,
        name: doc.name,
        reason:
          doc.antivirusStatus === 'INFECTED'
            ? 'bloque par l\'antivirus'
            : 'analyse antivirus non terminee',
      });
      continue;
    }

    let bytes: Uint8Array;
    try {
      bytes = await doc.load();
    } catch {
      excluded.push({ id: doc.id, name: doc.name, reason: 'fichier introuvable ou illisible' });
      continue;
    }

    if (totalBytes + bytes.length > PACK_MAX_TOTAL_BYTES) {
      excluded.push({ id: doc.id, name: doc.name, reason: 'limite de taille du dossier PDF atteinte' });
      continue;
    }

    try {
      if (isPdf(doc.mimeType, bytes)) {
        const src = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
        const pages = await body.copyPages(src, src.getPageIndices());
        pages.forEach((p) => body.addPage(p));
        included.push({ id: doc.id, name: doc.name, pages: pages.length });
      } else if (doc.mimeType === 'image/jpeg' || doc.mimeType === 'image/png') {
        await appendImagePage(body, bytes, doc.mimeType);
        included.push({ id: doc.id, name: doc.name, pages: 1 });
      } else {
        excluded.push({
          id: doc.id,
          name: doc.name,
          reason: 'format non fusionnable (a telecharger separement)',
        });
        continue;
      }
      totalBytes += bytes.length;
    } catch {
      excluded.push({ id: doc.id, name: doc.name, reason: 'PDF protege, chiffre ou corrompu' });
    }
  }

  // ---- Page de garde ----
  const coverPages = Math.max(
    1,
    Math.ceil(coverLineCount(input.missingPieces.length, included.length, excluded.length) / LINES_PER_PAGE)
  );
  let cursor = coverPages + 1;
  const withRanges = included.map((d) => {
    const entry = { ...d, firstPage: cursor };
    cursor += d.pages;
    return entry;
  });

  const lines: CoverLine[] = [
    { text: `Dossier ${input.dossier.numero}`, bold: true, size: 20 },
    { text: `Client : ${input.dossier.clientName}` },
    { text: `Objet : ${input.dossier.objet ? truncate(input.dossier.objet, 90) : '-'}` },
    { text: `Genere le ${now.toLocaleDateString('fr-FR')} a ${now.toLocaleTimeString('fr-FR')} par MemoLib` },
    {
      text:
        input.missingPieces.length === 0
          ? 'Etat : dossier COMPLET (aucune piece obligatoire manquante)'
          : `Etat : dossier INCOMPLET (${input.missingPieces.length} piece(s) obligatoire(s) manquante(s))`,
      bold: true,
    },
    { text: `${withRanges.length} document(s) inclus, ${excluded.length} exclu(s)` },
    { text: '', gap: true },
    { text: 'Pieces obligatoires manquantes', bold: true },
    ...(input.missingPieces.length === 0
      ? [{ text: '  Aucune' }]
      : input.missingPieces.map((m) => ({ text: `  - ${truncate(m, 100)}` }))),
    { text: '', gap: true },
    { text: 'Sommaire', bold: true },
    ...withRanges.map((d) => ({
      text: `  p. ${d.firstPage}${d.pages > 1 ? `-${d.firstPage + d.pages - 1}` : ''}   ${truncate(d.name, 80)}`,
    })),
    ...(excluded.length > 0
      ? [
          { text: '', gap: true },
          { text: 'Documents exclus (a verifier ou a joindre separement)', bold: true },
          ...excluded.map((e) => ({ text: `  - ${truncate(e.name, 60)} : ${e.reason}` })),
        ]
      : []),
  ];

  const cover = await buildCover(lines);
  if (cover.getPageCount() !== coverPages) {
    // Garde-fou : les numeros du sommaire seraient decales.
    throw new Error('Pagination de la page de garde incoherente');
  }

  const out = await PDFDocument.create();
  out.setTitle(pdfSafe(`Dossier ${input.dossier.numero}`));
  out.setProducer('MemoLib');
  out.setCreator('MemoLib');
  out.setCreationDate(now);
  const coverCopies = await out.copyPages(cover, cover.getPageIndices());
  coverCopies.forEach((p) => out.addPage(p));
  if (body.getPageCount() > 0) {
    const bodyCopies = await out.copyPages(body, body.getPageIndices());
    bodyCopies.forEach((p) => out.addPage(p));
  }

  const bytes = await out.save();
  return { bytes, included: withRanges, excluded, totalPages: out.getPageCount() };
}
