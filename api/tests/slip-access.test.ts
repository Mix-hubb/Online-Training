// 2026-12-03: a transfer slip opens the course at once. An admin checks the money later: confirm, close the course, or ban.
import { beforeEach, describe, expect, it } from 'vitest';
import { sentMails } from '../src/mail.js';
import { markOrderPaid } from '../src/lib/order-paid.js';
import { as, makeCourse, makeUser, pngBase64, prisma, resetDb } from './helpers.js';

beforeEach(async () => {
  await resetDb();
  sentMails.length = 0;
});

const slip = { file: { dataBase64: pngBase64() } };

async function setup() {
  const [u, admin] = [await makeUser(), await makeUser('ADMIN')];
  await prisma.partner.create({ data: { name: 'P', sharePercentBp: 1000 } });
  const c = await makeCourse({ isFree: false, priceMinor: 1000, priceThbMinor: 35000, quiz: {} });
  const lesson = await prisma.lesson.findFirstOrThrow({ where: { courseId: c.id }, orderBy: { order: 'asc' } });
  const o = (await as(u.id).post(`/courses/${c.id}/checkout/bank-transfer`)).body.order as { id: string };
  const send = () => as(u.id).post(`/orders/${o.id}/slip`).send(slip);
  const reject = (extra = {}) => as(admin.id).post(`/admin/payments/${o.id}/reject`).send({ reason: 'Wrong amount', ...extra });
  const open = async () => (await as(u.id).get(`/courses/${c.slug}/viewer`)).body.viewer.enrolled as boolean;
  const watch = () => as(u.id).put(`/lessons/${lesson.id}/progress`).send({ position: 1, watchedDelta: 1 });
  return { u, admin, c, lesson, o, send, reject, open, watch };
}

describe('slip access', () => {
  it('the course opens on upload; the sale and the shares are recorded only when the admin confirms', async () => {
    const t = await setup();
    expect(await t.open()).toBe(false);
    expect((await t.watch()).status).toBe(403);
    expect((await t.send()).status).toBe(201);
    expect(await t.open()).toBe(true);
    expect((await t.watch()).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: t.o.id } })).status).toBe('AWAITING_SLIP');
    expect(await prisma.revenueEntry.count()).toBe(0);

    expect((await as(t.admin.id).post(`/admin/payments/${t.o.id}/approve`)).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: t.o.id } })).status).toBe('PAID');
    expect(await prisma.revenueEntry.count()).toBe(1);
    expect(await t.open()).toBe(true);
  });

  it('two slips at once: one is kept', async () => {
    const t = await setup();
    expect((await Promise.all([t.send(), t.send()])).map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.paymentSlip.count()).toBe(1);
  });

  it('closing the course shuts every door, keeps the progress, and a new slip opens it again', async () => {
    const t = await setup();
    await t.send();
    await t.watch();
    const e = await prisma.enrollment.findFirstOrThrow();
    const a = await prisma.quizAttempt.create({ data: { enrollmentId: e.id, quizId: (await prisma.quiz.findFirstOrThrow()).id, cycle: 1, status: 'PENDING_REVIEW' } });
    await prisma.certificate.create({ data: { number: 'OT-2026-000001', enrollmentId: e.id, attemptId: a.id } });
    expect((await as().get('/certificates/OT-2026-000001')).status).toBe(200);

    expect((await t.reject()).body).toMatchObject({ ok: true, courseClosed: true });
    expect(await t.open()).toBe(false);
    const learner = as(t.u.id);
    const statuses = await Promise.all([
      t.watch(),
      learner.get(`/lessons/${t.lesson.id}/play`),
      learner.get(`/courses/${t.c.slug}/learn`),
      learner.get(`/courses/${t.c.id}/quiz`),
      learner.get(`/attempts/${a.id}`),
      learner.post(`/courses/${t.c.id}/threads`).send({ subject: 'Hi', body: 'Hello' }),
    ]);
    expect(statuses.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403]);
    expect((await as().get('/certificates/OT-2026-000001')).status).toBe(404);
    expect((await learner.get('/me/certificates')).body).toEqual([]);
    expect((await as(t.admin.id).get('/admin/dashboard')).body.enrollments).toBe(0);
    expect(sentMails.at(-1)!.text).toContain('The course is closed until you send a correct slip');

    expect((await t.send()).status).toBe(201);
    expect(await t.open()).toBe(true);
    expect((await prisma.enrollment.findFirstOrThrow()).id).toBe(e.id);
    expect(await prisma.lessonProgress.count()).toBe(1);
    expect((await as().get('/certificates/OT-2026-000001')).status).toBe(200);
  });

  it('a closed course can be paid another way', async () => {
    const t = await setup();
    await t.send();
    await t.reject();
    expect((await as(t.u.id).post(`/courses/${t.c.id}/checkout`).send({ method: 'card', currency: 'usd' })).status).toBe(201);
    expect(await t.open()).toBe(true);
  });

  it('a course paid with another order stays open', async () => {
    const t = await setup();
    await t.send();
    const card = await prisma.order.create({ data: { userId: t.u.id, courseId: t.c.id, amountMinor: 1000, currency: 'usd', status: 'PENDING', method: 'card', provider: 'STRIPE' } });
    await markOrderPaid(card.id);
    expect((await t.reject()).body.courseClosed).toBe(false);
    expect(await t.open()).toBe(true);
  });

  it('ban: the course closes, the account is locked out and gets no mail', async () => {
    const t = await setup();
    await t.send();
    const before = sentMails.length;
    expect((await t.reject({ ban: true })).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: t.u.id } })).status).toBe('BANNED');
    expect((await prisma.enrollment.findFirstOrThrow()).suspendedAt).not.toBeNull();
    expect((await as(t.u.id).get('/me/courses')).status).toBe(403);
    expect(sentMails).toHaveLength(before);
    expect((await prisma.auditLog.findMany({ select: { action: true } })).map((x) => x.action).sort()).toEqual(['payment_slip.reject', 'user.ban']);
    expect(await prisma.revenueEntry.count()).toBe(0);
  });

  it('only an admin can check slips', async () => {
    const t = await setup();
    await t.send();
    const ins = await makeUser('INSTRUCTOR');
    expect((await as(ins.id).post(`/admin/payments/${t.o.id}/approve`)).status).toBe(403);
    expect((await as(t.u.id).post(`/admin/payments/${t.o.id}/reject`).send({ reason: 'x', ban: true })).status).toBe(403);
  });
});
