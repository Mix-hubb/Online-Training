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
function originOf(value: string | undefined): string {
  const raw = (value ?? '').trim().replace(/\/+$/, '');
  if (raw.startsWith('/')) return ''; // "/api": same site as the page, nothing to preconnect
  try {
    return raw ? new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin : '';
  } catch {
    return '';
  }
}

function preconnectApi(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const api = originOf(env.VITE_API_URL);
  // The CDN for public pages (VITE_PUBLIC_API_URL) is read without cookies, so its connection is a separate one.
  const cdn = originOf(env.VITE_PUBLIC_API_URL);
  const tags = [
    ...(api ? [{ tag: 'link', attrs: { rel: 'preconnect', href: api, crossorigin: 'use-credentials' }, injectTo: 'head' as const }] : []),
    ...(cdn && cdn !== api ? [{ tag: 'link', attrs: { rel: 'preconnect', href: cdn, crossorigin: 'anonymous' }, injectTo: 'head' as const }] : []),
  ];
  return { name: 'preconnect-api', transformIndexHtml: () => tags };
}

export default defineConfig(({ mode }) => ({
  plugins: [vue(), vuetify({ autoImport: true }), preconnectApi(mode)],
  // Scan every page at startup so Vuetify components are pre-bundled once
  // (otherwise dev reloads the page the first time each component is used).
  optimizeDeps: { entries: ['index.html', 'src/**/*.vue'] },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
}));
