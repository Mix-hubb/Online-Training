// Payment rules of 2026-12-03: expired transfers, paying twice, "Mark as paid".
import { beforeEach, describe, expect, it } from 'vitest';
import { markOrderPaid } from '../src/lib/order-paid.js';
import { markAsPaid } from '../src/modules/revenue/payout.service.js';
import { as, makeCourse, makeUser, pngBase64, prisma, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('payments', () => {
  const paidCourse = () => makeCourse({ isFree: false, priceMinor: 1000, priceThbMinor: 35000 });
  const slip = { file: { dataBase64: pngBase64() } };

  it('an expired transfer takes no slip and is replaced by a new order at the new price', async () => {
    const u = await makeUser();
    const c = await paidCourse();
    const start = () => as(u.id).post(`/courses/${c.id}/checkout/bank-transfer`);
    const first = (await start()).body.order;
    await prisma.course.update({ where: { id: c.id }, data: { priceThbMinor: 99000 } });
    expect((await start()).body.order.id).toBe(first.id); // still in time: the price it was made with
    await prisma.order.update({ where: { id: first.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await as(u.id).get(`/orders/${first.id}`)).body.expired).toBe(true);
    expect((await as(u.id).post(`/orders/${first.id}/slip`).send(slip)).status).toBe(409);
    const next = await start();
    expect(next.status).toBe(201);
    expect(next.body.order).toMatchObject({ amountMinor: 99000, expired: false });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: first.id } })).status).toBe('FAILED');
  });

  it('a slip under review keeps an expired order; a rejected slip gives time for a new one', async () => {
    const u = await makeUser();
    const admin = await makeUser('ADMIN');
    const c = await paidCourse();
    const o = (await as(u.id).post(`/courses/${c.id}/checkout/bank-transfer`)).body.order;
    await as(u.id).post(`/orders/${o.id}/slip`).send(slip);
    await prisma.order.update({ where: { id: o.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await as(u.id).get(`/orders/${o.id}`)).body).toMatchObject({ status: 'AWAITING_SLIP' });
    await as(admin.id).post(`/admin/payments/${o.id}/reject`).send({ reason: 'Blurry' });
    expect((await as(u.id).post(`/orders/${o.id}/slip`).send(slip)).status).toBe(201);
  });

  it('no second payment method while a slip is being checked', async () => {
    const u = await makeUser();
    const c = await paidCourse();
    const o = (await as(u.id).post(`/courses/${c.id}/checkout/bank-transfer`)).body.order;
    await as(u.id).post(`/orders/${o.id}/slip`).send(slip);
    const card = await as(u.id).post(`/courses/${c.id}/checkout`).send({ method: 'card', currency: 'usd' });
    expect(card.status).toBe(409);
    expect(card.body.error.code).toBe('VALIDATION_FAILED');
    // The transfer itself can be opened again to see its status.
    expect((await as(u.id).post(`/courses/${c.id}/checkout/bank-transfer`)).body.order.id).toBe(o.id);
  });

  it('a second payment is recorded without shares and reported to the admins; open transfers close', async () => {
    const u = await makeUser();
    const admin = await makeUser('ADMIN');
    await prisma.partner.create({ data: { name: 'P', sharePercentBp: 1000 } });
    const c = await paidCourse();
    const mk = (status: 'PENDING' | 'AWAITING_SLIP', method: string) =>
      prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 1000, currency: 'usd', status, method, provider: status === 'PENDING' ? 'STRIPE' : 'BANK_TRANSFER' } });
    const [a, b, open, sent] = [await mk('PENDING', 'card'), await mk('PENDING', 'card'), await mk('AWAITING_SLIP', 'bank'), await mk('AWAITING_SLIP', 'usdt')];
    await prisma.paymentSlip.create({ data: { orderId: sent.id, storageKey: 'k', mime: 'image/png', sizeBytes: 1 } });
    await Promise.all([markOrderPaid(a.id), markOrderPaid(b.id)]);
    expect(await prisma.order.count({ where: { status: 'PAID' } })).toBe(2);
    expect(await prisma.revenueEntry.count()).toBe(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: open.id } })).status).toBe('FAILED');
    expect((await prisma.order.findUniqueOrThrow({ where: { id: sent.id } })).status).toBe('AWAITING_SLIP');
    const notes = await prisma.notification.findMany({ where: { userId: admin.id } });
    expect(notes).toHaveLength(1);
    expect(notes[0].text).toContain('paid twice');
    expect((await as(admin.id).get('/admin/payments/review')).body[0].alreadyPaid).toBe(true);
  });

  it('"Mark as paid" covers only what the admin saw', async () => {
    const admin = await makeUser('ADMIN');
    const p = await prisma.partner.create({ data: { name: 'P', sharePercentBp: 1000 } });
    const c = await paidCourse();
    const sale = async () => {
      const u = await makeUser();
      const o = await prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 1000, currency: 'usd' } });
      await markOrderPaid(o.id);
    };
    await sale();
    const [seen] = (await as(admin.id).get('/admin/revenue/balances')).body;
    expect(seen.outstandingMinor).toBe(100);
    await new Promise((r) => setTimeout(r, 5));
    await sale();
    const body = { partnerId: p.id, currency: 'usd', amountMinor: seen.outstandingMinor, upTo: seen.upTo };
    expect((await as(admin.id).post('/admin/revenue/payouts').send({ ...body, amountMinor: 999 })).status).toBe(409);
    const r = await as(admin.id).post('/admin/revenue/payouts').send(body);
    expect(r.status).toBe(201);
    expect(r.body.totalMinor).toBe(100);
    expect((await as(admin.id).get('/admin/revenue/balances')).body[0].outstandingMinor).toBe(100);
    await expect(markAsPaid({ ...body, upTo: new Date(seen.upTo) }, admin.id)).rejects.toThrow('Nothing to pay');
  });
});
