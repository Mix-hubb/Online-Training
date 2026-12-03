// 2026-12-02: receipt, slip rejected, free enrolment, certificate and payout mails, sent after the commit.
import { beforeEach, describe, expect, it } from 'vitest';
import { mailTest, sentMails } from '../src/mail.js';
import { markOrderPaid } from '../src/lib/order-paid.js';
import { transactionWithMail, mailAfterCommit } from '../src/lib/mail-outbox.js';
import { as, completeAllLessons, enroll, makeCourse, makeUser, optionIds, prisma, resetDb } from './helpers.js';

const mailsTo = (to: string) => sentMails.filter((m) => m.to === to);

async function bankOrderWithSlip(userId: string, courseId: string) {
  const o = await prisma.order.create({
    data: { userId, courseId, amountMinor: 350000, currency: 'thb', provider: 'BANK_TRANSFER', method: 'bank', status: 'AWAITING_SLIP' },
  });
  await prisma.paymentSlip.create({ data: { orderId: o.id, storageKey: 'slips/x.png', mime: 'image/png', sizeBytes: 10 } });
  return o;
}

describe('notification mails', () => {
  beforeEach(async () => {
    await resetDb();
    sentMails.length = 0;
    mailTest.failNext = 0;
  });

  it('paid order: one receipt with amount, method and links; a second call sends nothing', async () => {
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 4900 });
    const o = await prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 4900, currency: 'usd', method: 'card', receiptUrl: 'https://pay.example/r/1' } });
    await markOrderPaid(o.id);
    await markOrderPaid(o.id);
    const mails = mailsTo(u.email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`Receipt for ${c.title}`);
    expect(mails[0].text).toContain('$49.00');
    expect(mails[0].text).toContain('Payment method: Card');
    expect(mails[0].text).toContain(o.id);
    expect(mails[0].text).toContain(`/learn/${c.slug}`);
    expect(mails[0].text).toContain('https://pay.example/r/1');
    expect(mails[0].html).toContain('Start learning');
  });

  it('bank slip approved -> "payment confirmed" receipt; rejected -> reason and a link to send a new slip', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 1000, priceThbMinor: 350000 });

    const rejected = await bankOrderWithSlip(u.id, c.id);
    expect((await as(admin.id).post(`/admin/payments/${rejected.id}/reject`).send({ reason: 'Amount does not match' })).status).toBe(200);
    let mails = mailsTo(u.email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`Transfer slip not accepted: ${c.title}`);
    expect(mails[0].text).toContain('Reason: Amount does not match');
    expect(mails[0].text).toContain(`/checkout/bank-transfer/${rejected.id}`);
    expect(mails[0].html).toContain('Amount does not match');

    await prisma.order.delete({ where: { id: rejected.id } });
    const ok = await bankOrderWithSlip(u.id, c.id);
    expect((await as(admin.id).post(`/admin/payments/${ok.id}/approve`)).status).toBe(200);
    mails = mailsTo(u.email);
    expect(mails).toHaveLength(2);
    expect(mails[1].subject).toBe(`Payment confirmed: ${c.title}`);
    expect(mails[1].text).toContain('Payment method: Bank transfer');
    expect(mails[1].text).toContain('THB');
  });

  it('free enrolment sends one "you are enrolled" mail', async () => {
    const u = await makeUser();
    const c = await makeCourse();
    expect((await as(u.id).post(`/courses/${c.id}/enroll`)).status).toBe(201);
    expect((await as(u.id).post(`/courses/${c.id}/enroll`)).status).toBe(409);
    const mails = mailsTo(u.email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`You are enrolled: ${c.title}`);
    expect(mails[0].text).toContain(`/learn/${c.slug}`);
  });

  it('passing the test mails the certificate; failing sends nothing', async () => {
    const u = await makeUser();
    const c = await makeCourse({ quiz: { maxAttempts: 3 } });
    const e = await enroll(u.id, c.id);
    await completeAllLessons(e.id);
    const ids = optionIds(c);
    const take = async (optionId: string) => {
      const start = await as(u.id).post(`/courses/${c.id}/quiz/start`);
      expect(start.status).toBe(201);
      return as(u.id).post(`/attempts/${start.body.id}/submit`).send({ answers: [{ questionId: ids.questionId, optionId }] });
    };
    expect((await take(ids.wrong)).status).toBe(200);
    expect(mailsTo(u.email)).toHaveLength(0);
    expect((await take(ids.right)).status).toBe(200);
    const cert = await prisma.certificate.findUniqueOrThrow({ where: { enrollmentId: e.id } });
    const mails = mailsTo(u.email);
    expect(mails).toHaveLength(1);
    expect(mails[0].subject).toBe(`Your certificate for ${c.title}`);
    expect(mails[0].text).toContain(`Certificate number: ${cert.number}`);
    expect(mails[0].text).toContain(`/certificates/${cert.number}`);
  });

  it('payout mails the partner account; a partner without an account gets nothing', async () => {
    const admin = await makeUser('ADMIN');
    const buyer = await makeUser();
    const login = await makeUser('PARTNER');
    const withLogin = await prisma.partner.create({ data: { name: 'Has login', sharePercentBp: 2000, userId: login.id } });
    const noLogin = await prisma.partner.create({ data: { name: 'No login', sharePercentBp: 1000, contact: 'someone@example.com' } });
    const c = await makeCourse({ isFree: false, priceMinor: 10000 });
    const o = await prisma.order.create({ data: { userId: buyer.id, courseId: c.id, amountMinor: 10000, currency: 'usd' } });
    await markOrderPaid(o.id);
    sentMails.length = 0;

    const res = await as(admin.id).post('/admin/revenue/payouts').send({ partnerId: withLogin.id, currency: 'usd', reference: 'TX-77' });
    expect(res.status).toBe(201);
    expect((await as(admin.id).post('/admin/revenue/payouts').send({ partnerId: noLogin.id, currency: 'usd' })).status).toBe(201);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].to).toBe(login.email);
    expect(sentMails[0].subject).toBe('Payout sent: $20.00');
    expect(sentMails[0].text).toContain('Transfer reference: TX-77');
    expect(sentMails[0].text).toContain('/partner/payouts');
  });

  it('a rolled-back transaction sends nothing; a failing provider does not undo the payment', async () => {
    const u = await makeUser();
    await expect(
      transactionWithMail(async (tx) => {
        mailAfterCommit(tx, { to: u.email, subject: 'never', text: 'x' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(mailsTo(u.email)).toHaveLength(0);

    const c = await makeCourse({ isFree: false, priceMinor: 4900 });
    const o = await prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 4900, currency: 'usd' } });
    mailTest.failNext = 1;
    expect((await markOrderPaid(o.id)).changed).toBe(true);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe('PAID');
  });

  it('banned users get no mail', async () => {
    const u = await makeUser();
    await prisma.user.update({ where: { id: u.id }, data: { status: 'BANNED' } });
    const c = await makeCourse({ isFree: false, priceMinor: 4900 });
    const o = await prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 4900, currency: 'usd' } });
    await markOrderPaid(o.id);
    expect(mailsTo(u.email)).toHaveLength(0);
  });
});
