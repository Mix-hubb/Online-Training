// 2026-12-01: admins attach the wire transfer slip to a payout; the payee sees it with their payouts.
import { beforeEach, describe, expect, it } from 'vitest';
import { as, makeUser, prisma, resetDb } from './helpers.js';

const pdf = { name: 'slip.pdf', dataBase64: Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n').toString('base64') };

describe('payout transfer slip', () => {
  beforeEach(resetDb);

  it('the admin attaches a slip; the instructor sees a link on their earnings; others cannot attach', async () => {
    const admin = await makeUser('ADMIN');
    const ins = await makeUser('INSTRUCTOR');
    const partner = await prisma.partner.create({ data: { name: ins.name, userId: ins.id } });
    const payout = await prisma.partnerPayout.create({ data: { partnerId: partner.id, currency: 'usd', totalMinor: 5000, paidAt: new Date(), reference: 'REF-1' } });

    const before = await as(admin.id).get('/admin/revenue/payouts');
    expect(before.body[0].slipUrl).toBeNull();
    expect(before.body[0]).not.toHaveProperty('slipKey');

    expect((await as(ins.id).post(`/admin/revenue/payouts/${payout.id}/slip`).send({ file: pdf })).status).toBe(403);
    const bad = { name: 'x.txt', dataBase64: Buffer.from('hello').toString('base64') };
    expect((await as(admin.id).post(`/admin/revenue/payouts/${payout.id}/slip`).send({ file: bad })).status).toBe(415);
    expect((await as(admin.id).post('/admin/revenue/payouts/nope/slip').send({ file: pdf })).status).toBe(404);

    const added = await as(admin.id).post(`/admin/revenue/payouts/${payout.id}/slip`).send({ file: pdf });
    expect(added.status).toBe(201);
    expect(added.body.slipMime).toBe('application/pdf');
    expect(typeof added.body.slipUrl).toBe('string');
    const row = await prisma.partnerPayout.findUniqueOrThrow({ where: { id: payout.id } });
    expect(row.slipKey).toMatch(/^payout-slips\//);

    const earnings = await as(ins.id).get('/instructor/earnings');
    expect(earnings.body.payouts[0].slipUrl).toEqual(expect.any(String));
    expect(earnings.body.payouts[0]).not.toHaveProperty('slipKey');
    expect(await prisma.auditLog.count({ where: { action: 'payout.slip_add', entityId: payout.id } })).toBe(1);
  });
});
