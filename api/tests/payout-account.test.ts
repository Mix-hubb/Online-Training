import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, makeUser, prisma, resetDb } from './helpers.js';
import { ibanValid } from '../src/modules/revenue/payout-account.routes.js';

// Made-up test values (the IBAN and SWIFT code are the public format examples).
const details = {
  accountHolderName: 'Test Holder',
  beneficiaryAddress: '1 Test Road, Bangkok 10110, Thailand',
  bankName: 'Test Bank',
  bankCountry: 'th',
  swiftBic: 'tstb th bk',
  accountNumber: '123-4-56789-0',
  currency: 'usd',
  routingCode: '',
};

describe('payout account (wire transfer details)', () => {
  beforeEach(resetDb);

  it('an instructor saves their details; the Partner row is created; the admin can read them', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const admin = await makeUser('ADMIN');
    expect((await as(ins.id).get('/me/payout-account')).body).toEqual({ account: null });

    const put = await as(ins.id).put('/me/payout-account').send(details);
    expect(put.status).toBe(200);
    expect(put.body.account).toMatchObject({ swiftBic: 'TSTBTHBK', bankCountry: 'TH', currency: 'USD', routingCode: null, accountNumber: '123-4-56789-0' });

    const partner = await prisma.partner.findUniqueOrThrow({ where: { userId: ins.id } });
    const own = await as(ins.id).get('/me/payout-account');
    expect(own.body.account.accountHolderName).toBe('Test Holder');
    const adminView = await as(admin.id).get(`/admin/partners/${partner.id}/payout-account`);
    expect(adminView.status).toBe(200);
    expect(adminView.body.account.accountNumber).toBe('123-4-56789-0');

    // The audit log names the changed fields, never the bank details themselves.
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: 'payout_account.create' } });
    expect(JSON.stringify(audit)).not.toContain('123-4-56789-0');
    expect(JSON.stringify(audit)).toContain('accountNumber');
  });

  it('a partner account can save; other roles cannot; nobody else can read them', async () => {
    const partnerUser = await makeUser('PARTNER');
    await prisma.partner.create({ data: { name: 'Co-investor', userId: partnerUser.id } });
    expect((await as(partnerUser.id).put('/me/payout-account').send(details)).status).toBe(200);

    const orphan = await makeUser('PARTNER'); // PARTNER login with no Partner record
    expect((await as(orphan.id).put('/me/payout-account').send(details)).status).toBe(403);
    const learner = await makeUser('USER');
    expect((await as(learner.id).get('/me/payout-account')).status).toBe(403);
    expect((await as(learner.id).put('/me/payout-account').send(details)).status).toBe(403);
    expect((await anon().get('/me/payout-account')).status).toBe(401);

    const ins = await makeUser('INSTRUCTOR');
    const p = await prisma.partner.findUniqueOrThrow({ where: { userId: partnerUser.id } });
    expect((await as(ins.id).get(`/admin/partners/${p.id}/payout-account`)).status).toBe(403);
    // The admin partner list does not carry bank details.
    const admin = await makeUser('ADMIN');
    expect(JSON.stringify((await as(admin.id).get('/admin/partners?include=instructors')).body)).not.toContain('123-4-56789-0');
  });

  it('checks SWIFT codes and IBAN check digits', async () => {
    const ins = await makeUser('INSTRUCTOR');
    expect((await as(ins.id).put('/me/payout-account').send({ ...details, swiftBic: 'ABC' })).status).toBe(400);
    expect((await as(ins.id).put('/me/payout-account').send({ ...details, bankName: '' })).status).toBe(400);
    expect((await as(ins.id).put('/me/payout-account').send({ ...details, accountNumber: 'GB82 WEST 1234 5698 7654 33' })).status).toBe(400);
    const ok = await as(ins.id).put('/me/payout-account').send({ ...details, accountNumber: 'GB82 WEST 1234 5698 7654 32' });
    expect(ok.status).toBe(200);
    expect(ibanValid('GB82WEST12345698765432')).toBe(true);
    expect(ibanValid('GB82WEST12345698765433')).toBe(false);
  });
});
