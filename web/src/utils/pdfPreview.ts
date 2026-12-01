// Draws page 1 of a PDF into a <canvas> with pdf.js (2026-12-01: the certificate on the verify page).
// pdf.js (~1 MB with its worker) is loaded only when a PDF is shown, not with the app.
// The legacy build also runs on older phone browsers (people open the page by scanning the QR code).

/** Renders page 1 at `pixelWidth` canvas pixels (CSS scales it down; extra pixels keep pinch-zoom sharp). */
export async function renderPdfFirstPage(url: string, canvas: HTMLCanvasElement, pixelWidth: number): Promise<void> {
  // `?worker&url`: Vite bundles the worker as a .js file. A raw .mjs file is served as
  // application/octet-stream by some static servers (nginx), and browsers refuse to run it.
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({
    url,
    standardFontDataUrl: `${import.meta.env.BASE_URL}pdfjs/standard_fonts/`,
    isEvalSupported: false,
  }).promise;
  try {
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: pixelWidth / base.width });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    await page.render({ canvasContext: ctx, viewport }).promise;
  } finally {
    void doc.destroy();
  }
}
