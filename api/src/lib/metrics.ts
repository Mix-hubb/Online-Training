// In-memory request metrics for the admin System status page (2026-12-01).
// Kept per minute for the last 24 hours. Everything resets when the process restarts (every deploy):
// `startedAt` tells the reader how far back the numbers go.
import type { RequestHandler } from 'express';

const MINUTES = 24 * 60;
const SAMPLE_SIZE = 1000;
const RECENT_ERRORS = 20;

interface Bucket {
  minute: number;
  count: number;
  errors: number;
  totalMs: number;
}

export interface ServerError {
  at: string;
  method: string;
  path: string;
  status: number;
  ms: number;
}

export const startedAt = new Date();
const buckets: (Bucket | undefined)[] = new Array(MINUTES);
let durations: number[] = [];
let recentErrors: ServerError[] = [];

/** Requests the page should not count: the healthcheck and the status page polling itself. */
const SKIP = /^\/(health|admin\/system\/status)\/?$/;

export function recordRequest(method: string, path: string, status: number, ms: number, now = Date.now()) {
  const minute = Math.floor(now / 60_000);
  const slot = minute % MINUTES;
  let b = buckets[slot];
  if (!b || b.minute !== minute) b = buckets[slot] = { minute, count: 0, errors: 0, totalMs: 0 };
  b.count++;
  b.totalMs += ms;
  durations.push(ms);
  if (durations.length > SAMPLE_SIZE) durations = durations.slice(-SAMPLE_SIZE);
  if (status >= 500) {
    b.errors++;
    recentErrors.unshift({ at: new Date(now).toISOString(), method, path, status, ms: Math.round(ms) });
    if (recentErrors.length > RECENT_ERRORS) recentErrors = recentErrors.slice(0, RECENT_ERRORS);
  }
}

function summary(minutes: number, now: number) {
  const current = Math.floor(now / 60_000);
  let requests = 0;
  let errors = 0;
  let totalMs = 0;
  for (const b of buckets) {
    if (b && current - b.minute < minutes) {
      requests += b.count;
      errors += b.errors;
      totalMs += b.totalMs;
    }
  }
  return { requests, errors5xx: errors, avgMs: requests ? Math.round(totalMs / requests) : null };
}

/** p95 of the last SAMPLE_SIZE requests (null before any request). */
function p95() {
  if (!durations.length) return null;
  const sorted = [...durations].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]);
}

export function metricsSnapshot(now = Date.now()) {
  return {
    since: startedAt.toISOString(),
    lastHour: summary(60, now),
    last24h: summary(MINUTES, now),
    p95Ms: p95(),
    recentErrors,
  };
}

/** Test helper. */
export function resetMetrics() {
  buckets.fill(undefined);
  durations = [];
  recentErrors = [];
}

/**
 * Times every request. The path is the matched route pattern (/admin/courses/:id), so no ids or query strings
 * are kept; unmatched requests are grouped as "(no route)".
 */
export const requestMetrics: RequestHandler = (req, res, next) => {
  if (req.method === 'OPTIONS' || SKIP.test(req.path)) return next();
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const route = req.route?.path as string | undefined;
    const path = route ? `${req.baseUrl}${route}` : '(no route)';
    recordRequest(req.method, path, res.statusCode, ms);
  });
  next();
};
