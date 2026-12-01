// 2026-12-01: /health checks the database; admins get a System status page (GET /admin/system/status).
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, as, makeUser, resetDb } from './helpers.js';
import { recordRequest, resetMetrics } from '../src/lib/metrics.js';
import { mailStats, mailTest, sendMail } from '../src/mail.js';
import { resetSystemCaches } from '../src/modules/admin/system.routes.js';
import { config } from '../src/config.js';

describe('system status', () => {
  beforeEach(async () => {
    await resetDb();
    resetMetrics();
    resetSystemCaches();
  });

  it('/health reports the database', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: 'up' });
  });

  it('only admins can read it', async () => {
    const user = await makeUser('USER');
    const ins = await makeUser('INSTRUCTOR');
    expect((await request(app).get('/admin/system/status')).status).toBe(401);
    expect((await as(user.id).get('/admin/system/status')).status).toBe(403);
    expect((await as(ins.id).get('/admin/system/status')).status).toBe(403);
  });

  it('shows api, database, traffic, services and activity without secrets', async () => {
    const admin = await makeUser('ADMIN');
    await request(app).get('/courses');
    const res = await as(admin.id).get('/admin/system/status');
    expect(res.status).toBe(200);
    const s = res.body;
    expect(s.api.status).toBe('ok');
    expect(s.api.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(s.database.reachable).toBe(true);
    expect(s.database.migrations.latest.name).toMatch(/^\d{14}_/);
    expect(s.database.migrations.failed).toEqual([]);
    expect(s.database.migrations.pending).toEqual([]);
    expect(s.services.map((x: { key: string }) => x.key)).toEqual(['storage', 'video', 'email', 'stripe']);
    expect(s.activity).toEqual({ failedOrders24h: 0, awaitingSlip: 0, slipsPending: 0, videosProcessing: 0, videosFailed: 0 });
    // The public request is counted under its route pattern; the status poll itself is not counted.
    expect(s.traffic.lastHour.requests).toBe(1);
    expect(s.traffic.recentErrors).toEqual([]);
    const text = JSON.stringify(s);
    for (const secret of [config.STRIPE_SECRET_KEY, config.STRIPE_WEBHOOK_SECRET, config.RESEND_API_KEY, config.JWT_SECRET, config.DATABASE_URL]) {
      if (secret) expect(text).not.toContain(secret);
    }
  });

  it('lists server errors by route and counts failed mails', async () => {
    const admin = await makeUser('ADMIN');
    recordRequest('POST', '/orders/:id/slip', 500, 42);
    mailTest.failNext = 1;
    const before = mailStats.failed;
    await expect(sendMail({ to: 'a@test.local', subject: 'x', text: 'x', html: 'x' })).rejects.toThrow();
    expect(mailStats.failed).toBe(before + 1);

    const s = (await as(admin.id).get('/admin/system/status')).body;
    expect(s.traffic.status).toBe('warning');
    expect(s.traffic.lastHour.errors5xx).toBe(1);
    expect(s.traffic.recentErrors[0]).toMatchObject({ method: 'POST', path: '/orders/:id/slip', status: 500, ms: 42 });
    expect(s.overall).not.toBe('ok');
    const email = s.services.find((x: { key: string }) => x.key === 'email');
    expect(email.detail).toContain(`${before + 1} failed`);
  });
});
