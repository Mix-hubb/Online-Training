// Money audit (2026-12-03): random sales checked against a separate calculation in whole numbers (BigInt), then the
// same totals in the report, the chart, the balances, the payouts and the CSV.
import { beforeEach, describe, expect, it } from 'vitest';
import { markOrderPaid } from '../src/lib/order-paid.js';
import { markAsPaid } from '../src/modules/revenue/payout.service.js';
import { as, makeCourse, makeUser, prisma, resetDb } from './helpers.js';

/** Repeatable random numbers. */
function rng(seed: number) {
  let s = seed;
  return (min: number, max: number) => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return min + (s % (max - min + 1));
  };
}
const part = (base: number, bp: number) => Number((BigInt(base) * BigInt(bp)) / 10000n);

async function pay(courseId: string, amountMinor: number, currency: string, userId?: string) {
  const o = await prisma.order.create({ data: { userId: userId ?? (await makeUser()).id, courseId, amountMinor, currency } });
  await markOrderPaid(o.id);
  return o;
}

async function owner(sharePercentBp: number) {
  const u = await makeUser('INSTRUCTOR');
  const data = { status: 'APPROVED' as const, sharePercentBp };
  await prisma.instructorProfile.upsert({ where: { userId: u.id }, create: { userId: u.id, phone: '', headline: '', bio: '', expertise: [], ...data }, update: data });
  return u;
}

describe('money audit', () => {
  beforeEach(resetDb);

  it('60 random sales: every share, every total and every payout match a separate calculation', async () => {
    const r = rng(20261203);
    const admin = await makeUser('ADMIN');
    const expected: Record<string, Record<string, number>> = {}; // partnerId -> currency -> sum
    let ledger = 0;
    for (let round = 0; round < 12; round++) {
      await prisma.partner.updateMany({ data: { sharePercentBp: 0 } });
      const shares = [r(0, 4000), r(0, 3000), r(0, 3000)];
      if (round === 0) shares.splice(0, 3, 3333, 3333, 3334); // 100% together
      for (const [i, sharePercentBp] of shares.entries()) {
        const name = `Investor ${i}`;
        const found = await prisma.partner.findFirst({ where: { name } });
        if (found) await prisma.partner.update({ where: { id: found.id }, data: { sharePercentBp } });
        else await prisma.partner.create({ data: { name, sharePercentBp } });
      }
      const investors = await prisma.partner.findMany({ where: { name: { startsWith: 'Investor' } } });
      // Even rounds: a course with an owner. Odd rounds: an older course with two instructors.
      const teachers: { id: string; bp: number }[] = [];
      let courseId: string;
      if (round % 2 === 0) {
        const bp = round === 2 ? 10000 : r(0, 10000);
        const u = await owner(bp);
        const helper = await makeUser('INSTRUCTOR');
        courseId = (await makeCourse({ ownerId: u.id, isFree: false, priceMinor: 1000 })).id;
        await prisma.courseInstructor.create({ data: { courseId, userId: helper.id, sharePercentBp: 2000 } }); // ignored: the course has an owner
        if (bp) teachers.push({ id: u.id, bp });
      } else {
        courseId = (await makeCourse({ isFree: false, priceMinor: 1000 })).id;
        for (const bp of [r(1, 5000), r(1, 5000)]) {
          const u = await makeUser('INSTRUCTOR');
          await prisma.courseInstructor.create({ data: { courseId, userId: u.id, sharePercentBp: bp } });
          teachers.push({ id: u.id, bp });
        }
      }
      for (let n = 0; n < 5; n++) {
        const currency = r(0, 1) ? 'usd' : 'thb';
        const amount = [1, 50, 99_999_999, r(50, 99_999), r(1000, 9_999_999)][n]!;
        const o = await pay(courseId, amount, currency);
        const rows = await prisma.revenueEntry.findMany({ where: { orderId: o.id }, include: { partner: true } });
        const want = new Map<string, number>();
        let left = amount;
        for (const t of teachers) {
          const p = await prisma.partner.findUniqueOrThrow({ where: { userId: t.id } });
          want.set(p.id, part(amount, t.bp));
          left -= part(amount, t.bp);
        }
        for (const p of investors) if (p.sharePercentBp) want.set(p.id, part(left, p.sharePercentBp));
        expect(Object.fromEntries(rows.map((x) => [x.partnerId, x.amountMinor]))).toEqual(Object.fromEntries(want));
        expect(rows.every((x) => x.currency === currency && x.amountMinor >= 0)).toBe(true);
        expect(rows.reduce((s, x) => s + x.amountMinor, 0)).toBeLessThanOrEqual(amount); // never more than the sale
        for (const [id, v] of want) ((expected[id] ??= {})[currency] = (expected[id]![currency] ?? 0) + v);
        ledger += want.size;
      }
    }
    const total = (cur: string) => Object.values(expected).reduce((s, e) => s + (e[cur] ?? 0), 0);
    const rep = (await as(admin.id).get('/admin/revenue?tz=Asia/Bangkok')).body;
    expect(rep.total).toBe(ledger);
    for (const cur of ['usd', 'thb']) {
      expect(rep.summary[cur]).toEqual({ earned: total(cur), paid: 0, outstanding: total(cur) });
      expect(rep.daily.filter((d: { currency: string }) => d.currency === cur).reduce((s: number, d: { amountMinor: number }) => s + d.amountMinor, 0)).toBe(total(cur));
    }
    const csv = (await as(admin.id).get('/admin/revenue.csv')).text.trim().split('\n');
    const col = csv[0]!.split(',').indexOf('share_amount');
    const cents = (s: string) => Number(s.replace('.', ''));
    expect(csv.slice(1).reduce((s, l) => s + cents(l.split(',')[col]!), 0)).toBe(total('usd') + total('thb'));

    const bal = (await as(admin.id).get('/admin/revenue/balances')).body as { partnerId: string; currency: string; outstandingMinor: number; upTo: string }[];
    for (const b of bal) {
      expect(b.outstandingMinor).toBe(expected[b.partnerId]![b.currency]);
      if (!b.outstandingMinor) continue;
      const p = await as(admin.id).post('/admin/revenue/payouts').send({ partnerId: b.partnerId, currency: b.currency, amountMinor: b.outstandingMinor, upTo: b.upTo });
      expect([p.status, p.body.totalMinor]).toEqual([201, b.outstandingMinor]);
    }
    const after = (await as(admin.id).get('/admin/revenue')).body.summary;
    for (const cur of ['usd', 'thb']) expect(after[cur]).toEqual({ earned: total(cur), paid: total(cur), outstanding: 0 });
  }, 120_000);

  it('the same payment or payout sent several times at once counts once', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 10000 });
    const p = await prisma.partner.create({ data: { name: 'P', sharePercentBp: 2500 } });
    const o = await prisma.order.create({ data: { userId: u.id, courseId: c.id, amountMinor: 10000, currency: 'usd' } });
    await Promise.all([1, 2, 3, 4].map(() => markOrderPaid(o.id)));
    expect(await prisma.revenueEntry.count()).toBe(1);
    const done = await Promise.allSettled([1, 2, 3].map(() => markAsPaid({ partnerId: p.id, currency: 'usd' }, admin.id)));
    expect(done.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect((await prisma.partnerPayout.findMany()).map((x) => x.totalMinor)).toEqual([2500]);
  });

  it('the earnings page shows what a sale pays now; the report and CSV show the real sale', async () => {
    const admin = await makeUser('ADMIN');
    const boss = await owner(3000);
    const helper = await owner(4000);
    const c = await makeCourse({ ownerId: boss.id, isFree: false, priceMinor: 10000 });
    await prisma.courseInstructor.upsert({ where: { courseId_userId: { courseId: c.id, userId: boss.id } }, create: { courseId: c.id, userId: boss.id }, update: {} });
    await prisma.courseInstructor.create({ data: { courseId: c.id, userId: helper.id, sharePercentBp: 1500 } });
    await prisma.partner.create({ data: { name: 'Helper', userId: helper.id } });
    await prisma.partner.create({ data: { name: 'Investor', sharePercentBp: 1000 } });
    await pay(c.id, 10000, 'usd');
    expect((await as(boss.id).get('/instructor/earnings')).body.courseShares).toMatchObject([{ id: c.id, sharePercentBp: 3000 }]);
    expect((await as(helper.id).get('/instructor/earnings')).body.courseShares).toMatchObject([{ id: c.id, sharePercentBp: 0 }]);
    const rows = (await as(admin.id).get('/admin/revenue')).body.rows as { partnerName: string }[];
    expect(rows.find((x) => x.partnerName === 'Investor')).toMatchObject({ orderMinor: 10000, baseMinor: 7000, amountMinor: 700 });
    expect((await as(admin.id).get('/admin/revenue.csv')).text).toContain(',USD,100.00,70.00,10.00,7.00,UNPAID');
  });

  it("the dashboard counts this month in the admin's time zone and leaves out a second payment", async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse({ isFree: false, priceMinor: 10000 });
    await pay(c.id, 10000, 'usd', u.id);
    await pay(c.id, 10000, 'usd', u.id); // paid twice
    const sales = async (tz: string) => (await as(admin.id).get(`/admin/dashboard?tz=${encodeURIComponent(tz)}`)).body.salesThisMonth;
    expect(await sales('Asia/Bangkok')).toEqual([{ currency: 'usd', amountMinor: 10000, orders: 1 }]);
    // First minute of this month in Bangkok counts there; one minute earlier does not.
    const bkk = new Date(Date.now() + 7 * 3600_000);
    const start = Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), 1) - 7 * 3600_000;
    const early = await pay(c.id, 500, 'thb');
    const set = (ms: number) => prisma.order.update({ where: { id: early.id }, data: { paidAt: new Date(ms) } });
    await set(start + 60_000);
    expect(await sales('Asia/Bangkok')).toContainEqual({ currency: 'thb', amountMinor: 500, orders: 1 });
    await set(start - 60_000);
    expect(await sales('Asia/Bangkok')).toHaveLength(1);
  });
});
