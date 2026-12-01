import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import vuetify from 'vite-plugin-vuetify';

/**
 * Adds <link rel="preconnect"> to the API origin (2026-11-26): the browser opens the connection (DNS + TLS)
 * while the app's JavaScript is still downloading, so the first API call does not wait for it.
 * Same normalisation as src/api/client.ts (adds https://, drops a trailing slash). Nothing is added when the
 * value is missing or not a valid URL.
 */
function preconnectApi(mode: string): Plugin {
  const raw = (loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL ?? '').trim().replace(/\/+$/, '');
  let origin = '';
  try {
    if (raw) origin = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    origin = '';
  }
  return {
    name: 'preconnect-api',
    transformIndexHtml: () => (origin ? [{ tag: 'link', attrs: { rel: 'preconnect', href: origin, crossorigin: 'use-credentials' }, injectTo: 'head' }] : []),
  };
}

/**
 * pdf.js font data at /pdfjs/standard_fonts/ (2026-12-01). The certificate PDF uses the standard PDF fonts
 * (Helvetica, Times) without embedding them; pdf.js needs these files to draw them exactly as in the PDF.
 * Served from node_modules in dev and copied into the build; fetched only when a certificate is shown.
 */
function pdfjsStandardFonts(): Plugin {
  const dir = fileURLToPath(new URL('./node_modules/pdfjs-dist/standard_fonts/', import.meta.url));
  return {
    name: 'pdfjs-standard-fonts',
    configureServer(server) {
      server.middlewares.use('/pdfjs/standard_fonts', (req, res, next) => {
        const name = path.basename(decodeURIComponent((req.url ?? '').split('?')[0]));
        const file = path.join(dir, name);
        if (!name || !fs.existsSync(file)) return next();
        res.setHeader('Content-Type', 'application/octet-stream');
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const name of fs.readdirSync(dir)) {
        this.emitFile({ type: 'asset', fileName: `pdfjs/standard_fonts/${name}`, source: fs.readFileSync(path.join(dir, name)) });
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), vuetify({ autoImport: true }), preconnectApi(mode), pdfjsStandardFonts()],
  // Scan every page at startup so Vuetify components are pre-bundled once
  // (otherwise dev reloads the page the first time each component is used).
  optimizeDeps: { entries: ['index.html', 'src/**/*.vue'] },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
}));
