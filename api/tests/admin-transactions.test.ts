import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, makeCourse, makeUser, prisma, resetDb } from './helpers.js';

async function order(userId: string, courseId: string, data: Partial<{ status: 'PENDING' | 'AWAITING_SLIP' | 'PAID' | 'FAILED'; method: string; currency: string; amountMinor: number; createdAt: Date; provider: 'STRIPE' | 'BANK_TRANSFER' | 'CRYPTO'; stripePaymentIntentId: string }> = {}) {
  return prisma.order.create({ data: { userId, courseId, amountMinor: 1000, currency: 'usd', method: 'card', status: 'PAID', ...data } });
}

describe('admin payment transactions', () => {
  beforeEach(resetDb);

  it('lists every order newest first with buyer, course, reference and slip, and filters them', async () => {
    const admin = await makeUser('ADMIN');
    const [a, b] = [await makeCourse(), await makeCourse()];
    const buyer = await makeUser();
    await prisma.user.update({ where: { id: buyer.id }, data: { name: 'Nida Buyer' } });
    const other = await makeUser();
    const card = await order(buyer.id, a.id, { stripePaymentIntentId: 'pi_123', createdAt: new Date('2026-12-01T10:00:00Z') });
    const bank = await order(other.id, b.id, { method: 'bank', provider: 'BANK_TRANSFER', currency: 'thb', amountMinor: 99000, status: 'AWAITING_SLIP', createdAt: new Date('2026-12-05T10:00:00Z') });
    await prisma.paymentSlip.create({ data: { orderId: bank.id, storageKey: 'slips/x.png', mime: 'image/png', sizeBytes: 10 } });
    await order(other.id, a.id, { status: 'FAILED', createdAt: new Date('2026-12-07T10:00:00Z') });

    const all = (await as(admin.id).get('/admin/transactions')).body;
    expect(all.total).toBe(3);
    expect(all.items[1]).toMatchObject({ id: bank.id, method: 'bank', status: 'AWAITING_SLIP', slip: { status: 'PENDING', url: null }, course: { id: b.id } });
    // a slip the admin has not approved yet is not shown here
    expect((await as(admin.id).get(`/admin/transactions/${bank.id}`)).body.slips).toEqual([expect.objectContaining({ status: 'PENDING', url: null })]);
    expect(all.items[2]).toMatchObject({ id: card.id, reference: 'pi_123', orderNo: card.id.slice(-8).toUpperCase(), user: { name: 'Nida Buyer' } });
    expect(all.paid).toEqual([{ currency: 'usd', amountMinor: 1000, count: 1 }]);

    const get = async (qs: string) => (await as(admin.id).get(`/admin/transactions?${qs}`)).body.items.map((i: { id: string }) => i.id);
    expect(await get('status=AWAITING_SLIP')).toEqual([bank.id]);
    expect(await get('method=card&status=PAID')).toEqual([card.id]);
    expect(await get(`courseId=${b.id}`)).toEqual([bank.id]);
    expect(await get('from=2026-12-01&to=2026-12-05')).toEqual([bank.id, card.id]);
    expect(await get('q=nida')).toEqual([card.id]);
    expect(await get(`q=${card.id.slice(-8).toUpperCase()}`)).toEqual([card.id]);
    expect((await as(admin.id).get('/admin/transactions?from=yesterday')).status).toBe(400);
  });

  it('exports CSV and shows one order with its slips', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const u = await makeUser();
    await prisma.user.update({ where: { id: u.id }, data: { name: '=cmd Buyer' } });
    const o = await order(u.id, c.id, { method: 'usdt', provider: 'CRYPTO', status: 'PAID' });
    await prisma.paymentSlip.create({ data: { orderId: o.id, storageKey: 'slips/y.png', mime: 'image/png', sizeBytes: 10, txHash: '0xabc', status: 'APPROVED' } });

    const csv = await as(admin.id).get('/admin/transactions.csv');
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    const lines = csv.text.replace(/^\uFEFF/, '').trim().split('\n');
    expect(lines[0]).toBe('date,paid_at,order,buyer,email,course,currency,amount,method,status,reference,slip');
    expect(lines[1]).toContain(`'=cmd Buyer`); // no formula injection
    expect(lines[1]).toContain('USD,10.00,usdt,PAID,0xabc,APPROVED');

    const one = (await as(admin.id).get(`/admin/transactions/${o.id}`)).body;
    expect(one).toMatchObject({ id: o.id, reference: '0xabc', slips: [{ status: 'APPROVED', txHash: '0xabc' }] });
    expect(one.slips[0].url).toBeTruthy();
    expect((await as(admin.id).get('/admin/transactions')).body.items[0].slip).toMatchObject({ status: 'APPROVED', url: expect.stringContaining('slips/y.png') });
    expect((await as(admin.id).get('/admin/transactions/nope')).status).toBe(404);
  });

  it('is for admins only', async () => {
    const u = await makeUser();
    expect((await as(u.id).get('/admin/transactions')).status).toBe(403);
    expect((await anon().get('/admin/transactions.csv')).status).toBe(401);
  });
});
