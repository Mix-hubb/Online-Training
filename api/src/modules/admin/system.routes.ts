// System status for admins (2026-12-01).
//   GET /admin/system/status
//     api       running since, uptime, deployed commit (Railway sets RAILWAY_GIT_COMMIT_SHA), memory
//     database  reachable or not, latency, latest applied migration, pending / failed migrations
//     traffic   requests, 5xx errors and response times (last hour / 24 h; in memory, reset on every deploy)
//     services  file storage, video, email, Stripe: ok | warning | down | off (never shows a key)
//     activity  failed orders and pending slips (24 h), videos still processing or failed
// The page polls this every 30 s, so the storage check is cached for 60 s and the endpoint skips the metrics.
import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { config } from '../../config.js';
import { pingDb } from '../../lib/health.js';
import { metricsSnapshot, startedAt } from '../../lib/metrics.js';
import { mailStats } from '../../mail.js';
import { storage } from '../../providers/storage/index.js';

export const systemAdminRouter = Router();

type Level = 'ok' | 'warning' | 'down' | 'off';
interface Service {
  key: string;
  label: string;
  status: Level;
  detail: string;
}

const STORAGE_CACHE_MS = 60_000;
let storageCache: { at: number; result: { ok: boolean; error?: string } } | null = null;

async function storageCheck() {
  if (!storageCache || Date.now() - storageCache.at > STORAGE_CACHE_MS) {
    storageCache = { at: Date.now(), result: await storage.check() };
  }
  return storageCache.result;
}

/** Test helper. */
export function resetSystemCaches() {
  storageCache = null;
}

async function migrations() {
  const rows = await prisma.$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
    SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"`;
  const applied = rows.filter((r) => r.finished_at && !r.rolled_back_at);
  const latest = applied.sort((a, b) => a.migration_name.localeCompare(b.migration_name)).at(-1) ?? null;
  let pending: string[] | null = null;
  try {
    const onDisk = (await fs.readdir(path.resolve('prisma/migrations'), { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    const done = new Set(applied.map((r) => r.migration_name));
    pending = onDisk.filter((n) => !done.has(n)).sort();
  } catch {
    pending = null; // migrations folder not shipped with this build
  }
  return {
    latest: latest ? { name: latest.migration_name, finishedAt: latest.finished_at!.toISOString() } : null,
    pending,
    failed: rows.filter((r) => !r.finished_at && !r.rolled_back_at).map((r) => r.migration_name),
  };
}

async function activity() {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [failedOrders24h, awaitingSlip, slipsPending, videosProcessing, videosFailed] = await Promise.all([
    prisma.order.count({ where: { status: 'FAILED', createdAt: { gte: dayAgo } } }),
    prisma.order.count({ where: { status: 'AWAITING_SLIP' } }),
    prisma.paymentSlip.count({ where: { status: 'PENDING' } }),
    prisma.lesson.count({ where: { videoStatus: 'PROCESSING', bunnyVideoId: { not: null } } }),
    prisma.lesson.count({ where: { videoStatus: 'FAILED' } }),
  ]);
  return { failedOrders24h, awaitingSlip, slipsPending, videosProcessing, videosFailed };
}

function stripeService(): Service {
  const key = config.STRIPE_SECRET_KEY;
  if (!key) {
    return { key: 'stripe', label: 'Card payments (Stripe)', status: config.isProd ? 'warning' : 'off', detail: 'No secret key set: card and PromptPay checkout are off.' };
  }
  const mode = /^(sk|rk)_live_/.test(key) ? 'Live mode' : /^(sk|rk)_test_/.test(key) ? 'Test mode' : 'Unknown key type';
  if (!config.STRIPE_WEBHOOK_SECRET) {
    return { key: 'stripe', label: 'Card payments (Stripe)', status: 'warning', detail: `${mode}. Webhook secret missing: paid orders will not unlock courses.` };
  }
  return { key: 'stripe', label: 'Card payments (Stripe)', status: 'ok', detail: `${mode}. Webhook secret set.` };
}

function emailService(): Service {
  const counts = `${mailStats.sent} sent, ${mailStats.failed} failed since the last restart.`;
  if (!config.RESEND_API_KEY) {
    return { key: 'email', label: 'Email (Resend)', status: config.isProd ? 'down' : 'off', detail: `No API key set: emails are only written to the log. ${counts}` };
  }
  if (mailStats.failed > 0) {
    return { key: 'email', label: 'Email (Resend)', status: 'warning', detail: `${counts} Last failure ${mailStats.lastFailedAt}.` };
  }
  return { key: 'email', label: 'Email (Resend)', status: 'ok', detail: counts };
}

async function storageService(): Promise<Service> {
  const r = await storageCheck();
  if (config.bunnyStorageEnabled) {
    return r.ok
      ? { key: 'storage', label: 'File storage (Bunny)', status: 'ok', detail: 'Public and private zones reachable.' }
      : { key: 'storage', label: 'File storage (Bunny)', status: 'down', detail: `Check failed: ${r.error}.` };
  }
  if (!r.ok) return { key: 'storage', label: 'File storage (server disk)', status: 'down', detail: `Upload folder not writable: ${r.error}.` };
  return config.isProd
    ? { key: 'storage', label: 'File storage (server disk)', status: 'warning', detail: 'Files are on the server disk and are lost on every redeploy. Set the Bunny storage variables.' }
    : { key: 'storage', label: 'File storage (local disk)', status: 'ok', detail: 'Development: files are in the upload folder.' };
}

function videoService(): Service {
  return config.bunnyStreamEnabled
    ? { key: 'video', label: 'Video (Bunny Stream)', status: 'ok', detail: 'Configured.' }
    : { key: 'video', label: 'Video (Bunny Stream)', status: config.isProd ? 'warning' : 'off', detail: 'Not configured: lessons use the development player.' };
}

const RANK: Record<Level, number> = { ok: 0, off: 0, warning: 1, down: 2 };
const worst = (levels: Level[]): Level => levels.reduce<Level>((w, l) => (RANK[l] > RANK[w] ? l : w), 'ok');

systemAdminRouter.get(
  '/system/status',
  h(async (_req, res) => {
    const db = await pingDb();
    const [mig, act, storageSvc] = await Promise.all([
      db.ok ? migrations().catch(() => null) : null,
      db.ok ? activity().catch(() => null) : null,
      storageService(),
    ]);
    const services = [storageSvc, videoService(), emailService(), stripeService()];
    const traffic = metricsSnapshot();

    let dbStatus: Level = db.ok ? 'ok' : 'down';
    if (db.ok && mig && (mig.failed.length || mig.pending?.length)) dbStatus = 'warning';
    const trafficStatus: Level = traffic.lastHour.errors5xx > 0 ? 'warning' : 'ok';

    const sha = process.env.RAILWAY_GIT_COMMIT_SHA;
    res.json({
      checkedAt: new Date().toISOString(),
      overall: worst([dbStatus, trafficStatus, ...services.map((s) => s.status)]),
      api: {
        status: 'ok' as Level,
        startedAt: startedAt.toISOString(),
        uptimeSec: Math.round(process.uptime()),
        version: sha ? sha.slice(0, 7) : null,
        versionMessage: process.env.RAILWAY_GIT_COMMIT_MESSAGE?.split('\n')[0].slice(0, 100) ?? null,
        environment: config.NODE_ENV,
        node: process.version,
        memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      },
      database: { status: dbStatus, reachable: db.ok, latencyMs: db.latencyMs, error: db.error ?? null, migrations: mig },
      traffic: { status: trafficStatus, ...traffic },
      services,
      activity: act,
    });
  }),
);
