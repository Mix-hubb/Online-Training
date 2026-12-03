// 2026-12-02: pay in USDT like a bank transfer. The admin sets the network and wallet; the learner sends the USD price
// in USDT, uploads a slip (and the transaction hash); an admin approves or rejects it.
import { beforeEach, describe, expect, it } from 'vitest';
import { mailTest, sentMails } from '../src/mail.js';
import { anon, as, makeCourse, makeUser, pngBase64, prisma, resetDb } from './helpers.js';

const ADDRESS = 'TQ1examplewalletaddress000000000000';
const slip = { name: 's.png', dataBase64: pngBase64() };

describe('USDT transfer', () => {
  beforeEach(async () => {
    await resetDb();
    sentMails.length = 0;
    mailTest.failNext = 0;
  });

  it('is offered only after an admin sets a wallet; the wallet is not landing content', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 2900, status: 'PUBLISHED' });
    const methods = async () => (await anon().get(`/courses/${c.slug}`)).body.paymentMethods.map((m: { method: string }) => m.method);
    expect(await methods()).not.toContain('usdt');
    expect((await as(u.id).post(`/courses/${c.id}/checkout/usdt`)).body.error.code).toBe('PAYMENT_METHOD_UNAVAILABLE');

    expect((await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'Bitcoin', address: ADDRESS })).status).toBe(400);
    expect((await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'TRC20 (Tron)', address: 'short' })).status).toBe(400);
    const set = await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'TRC20 (Tron)', address: ADDRESS, note: 'Tron only' });
    expect(set.status).toBe(200);
    expect(set.body.wallet).toEqual({ network: 'TRC20 (Tron)', address: ADDRESS, note: 'Tron only' });
    expect((await as(u.id).put('/admin/settings/usdt-wallet').send({ network: 'TRC20 (Tron)', address: ADDRESS })).status).toBe(403);

    expect(await methods()).toContain('usdt');
    const landing = await anon().get('/landing');
    expect(JSON.stringify(landing.body)).not.toContain(ADDRESS);
    expect(JSON.stringify((await as(admin.id).get('/admin/landing')).body)).not.toContain(ADDRESS);
    expect((await as(admin.id).put('/admin/landing').send({ sections: [{ key: 'usdt', content: {} }] })).status).toBe(400);

    await as(admin.id).delete('/admin/settings/usdt-wallet');
    expect(await methods()).not.toContain('usdt');
  });

  it('checkout keeps the wallet shown; slip with hash; reject mails the USDT amount; approve enrols', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 2900, status: 'PUBLISHED' });
    await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'TRC20 (Tron)', address: ADDRESS });

    const start = await as(u.id).post(`/courses/${c.id}/checkout/usdt`);
    expect(start.status).toBe(201);
    expect(start.body.order).toMatchObject({ amountMinor: 2900, currency: 'usd', method: 'usdt', status: 'AWAITING_SLIP', payNetwork: 'TRC20 (Tron)', payAddress: ADDRESS });
    const id = start.body.order.id;
    expect((await as(u.id).post(`/courses/${c.id}/checkout/usdt`)).body.order.id).toBe(id); // reused while open

    // Changing the wallet later does not change what this order showed.
    await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'BEP20 (BNB Smart Chain)', address: '0x' + 'a'.repeat(40) });
    expect((await as(u.id).get(`/orders/${id}`)).body.payAddress).toBe(ADDRESS);

    expect((await as(u.id).post(`/orders/${id}/slip`).send({ file: slip, txHash: 'not a hash!' })).status).toBe(400);
    expect((await as(u.id).post(`/orders/${id}/slip`).send({ file: slip, txHash: 'abc123DEF' })).status).toBe(201);
    const review = await as(admin.id).get('/admin/payments/review');
    expect(review.body[0]).toMatchObject({ txHash: 'abc123DEF', order: { method: 'usdt', payNetwork: 'TRC20 (Tron)', payAddress: ADDRESS } });

    expect((await as(admin.id).post(`/admin/payments/${id}/reject`).send({ reason: 'Nothing arrived' })).status).toBe(200);
    expect(sentMails.at(-1)!.text).toContain('29.00 USDT');
    expect(sentMails.at(-1)!.text).toContain(`/checkout/usdt/${id}`);

    await as(u.id).post(`/orders/${id}/slip`).send({ file: slip });
    sentMails.length = 0;
    expect((await as(admin.id).post(`/admin/payments/${id}/approve`)).status).toBe(200);
    expect(await prisma.enrollment.count({ where: { userId: u.id, courseId: c.id } })).toBe(1);
    expect(sentMails[0].subject).toBe(`Payment confirmed: ${c.title}`);
    expect(sentMails[0].text).toContain('USDT transfer');
  });

  it('can be cancelled before a slip is sent', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 2900, status: 'PUBLISHED' });
    await as(admin.id).put('/admin/settings/usdt-wallet').send({ network: 'TRC20 (Tron)', address: ADDRESS });
    const id = (await as(u.id).post(`/courses/${c.id}/checkout/usdt`)).body.order.id;
    expect((await as(u.id).post(`/orders/${id}/cancel`)).status).toBe(200);
    expect((await prisma.order.findUniqueOrThrow({ where: { id } })).status).toBe('FAILED');
  });
});
