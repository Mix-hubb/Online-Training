// The real certificate as a picture for the public verify page (2026-12-03): the same PDF the owner downloads,
// drawn by PDFium and stored as WebP. The PDF file itself stays private to the owner and admins.
// Drawing takes ~0.2 s of CPU on a public route, so recent pictures are kept in memory for 5 minutes
// (and the CDN keeps them too). The key is everything printed on it, so an edit makes a new picture at once.
import { PDFiumLibrary } from '@hyzyla/pdfium';
import sharp from 'sharp';
import { renderCertificatePdf, type CertificatePdfInput } from './certificate-pdf.js';

const KEEP_MS = 5 * 60_000;
const KEEP_MAX = 50;
const kept = new Map<string, { at: number; image: Promise<Buffer> }>();
let library: Promise<PDFiumLibrary> | null = null;

async function draw(input: CertificatePdfInput): Promise<Buffer> {
  const pdf = await renderCertificatePdf(input);
  library ??= PDFiumLibrary.init();
  const doc = await (await library).loadDocument(pdf);
  try {
    const page = await doc.getPage(0).render({
      scale: 2,
      render: ({ data, width, height }) => sharp(data, { raw: { width, height, channels: 4 } }).webp({ quality: 88 }).toBuffer(),
    });
    return Buffer.from(page.data);
  } finally {
    doc.destroy();
  }
}

export function certificateImage(input: CertificatePdfInput): Promise<Buffer> {
  const key = JSON.stringify(input);
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.image;
  kept.delete(key);
  const image = draw(input);
  kept.set(key, { at: Date.now(), image });
  image.catch(() => kept.delete(key));
  if (kept.size > KEEP_MAX) kept.delete(kept.keys().next().value!);
  return image;
}
