// Database reachability for GET /health (Railway healthcheck) and the admin System status page (2026-12-01).
import { prisma } from '../db.js';

const DB_TIMEOUT_MS = 3000;

export interface DbPing {
  ok: boolean;
  latencyMs: number;
  /** Short reason when ok is false: a Prisma error code (P1001 ...) or TIMEOUT. Never a connection string. */
  error?: string;
}

export async function pingDb(timeoutMs = DB_TIMEOUT_MS): Promise<DbPing> {
  const start = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), timeoutMs);
      }),
    ]);
    return { ok: true, latencyMs: Math.round(performance.now() - start) };
  } catch (e) {
    const code = (e as { code?: string; errorCode?: string }).code ?? (e as { errorCode?: string }).errorCode;
    return { ok: false, latencyMs: Math.round(performance.now() - start), error: code ?? 'UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
}
