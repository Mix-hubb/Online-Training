// Learner details and partner company details: who reads and writes what.
import { beforeEach, describe, expect, it } from 'vitest';
import { as, makeUser, prisma, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('profile details', () => {
  it('a learner saves their own details, an admin reads them, wrong values are refused', async () => {
    const [u, admin, other] = [await makeUser(), await makeUser('ADMIN'), await makeUser()];
    expect((await as(u.id).get('/me/learner-profile')).body.profile).toBeNull();
    const ok = await as(u.id).put('/me/learner-profile').send({ phone: '+66 81 234 5678', birthYear: '1990', country: 'th', occupation: 'EMPLOYED', company: '  ', goals: 'Learn' });
    expect(ok.body.profile).toMatchObject({ phone: '+66 81 234 5678', birthYear: 1990, country: 'TH', company: null, goals: 'Learn' });
    expect((await as(u.id).put('/me/learner-profile').send({ phone: 'call me' })).status).toBe(400);
    expect((await as(u.id).put('/me/learner-profile').send({ birthYear: 2999 })).status).toBe(400);
    expect((await as(u.id).put('/me/learner-profile').send({ occupation: 'KING' })).status).toBe(400);
    expect((await as(admin.id).get(`/admin/users/${u.id}`)).body.profile.country).toBe('TH');
    expect((await as(other.id).get('/me/learner-profile')).body.profile).toBeNull();
    expect((await as(other.id).get(`/admin/users/${u.id}`)).status).toBe(403);
  });

  it('a partner keeps the company details, an admin keeps the contract and the internal note', async () => {
    const [p, admin, learner] = [await makeUser('PARTNER'), await makeUser('ADMIN'), await makeUser()];
    const partner = await prisma.partner.upsert({ where: { userId: p.id }, create: { name: 'Example Co', userId: p.id }, update: {} });
    const base = { legalName: 'Example Company Limited', contactEmail: 'Office@Example.co.th', taxId: '0105500000000' };
    const url = `/admin/partners/${partner.id}`;
    const put = await as(admin.id).put(`${url}/contract`).send({ contractNo: 'C-1', contractStart: '2026-01-01', contractEnd: '2027-01-01', internalNote: 'secret' });
    expect(put.body.company).toMatchObject({ legalName: partner.name, contractNo: 'C-1' });
    expect((await as(admin.id).put(`${url}/contract`).send({ contractStart: '2027-01-01', contractEnd: '2026-01-01' })).status).toBe(400);

    expect((await as(p.id).put('/me/partner-company').send(base)).body.company.contactEmail).toBe('office@example.co.th');
    // The admin reads the company but cannot change it.
    expect((await as(admin.id).put(`${url}/company`).send({ ...base, legalName: 'Changed' })).status).toBe(404);
    await as(admin.id).put(`${url}/contract`).send({ contractNo: 'C-1', internalNote: 'secret', legalName: 'Changed', taxId: '' });
    expect((await as(admin.id).get(`${url}/company`)).body.company).toMatchObject({ legalName: 'Example Company Limited', taxId: '0105500000000', internalNote: 'secret' });

    const mine = await as(p.id).get('/me/partner-company');
    expect(mine.body.company.legalName).toBe('Example Company Limited');
    expect(mine.body.company).not.toHaveProperty('internalNote');
    expect(mine.body.company).not.toHaveProperty('contractNo');
    expect((await as(p.id).put('/me/partner-company').send({ ...base, tradingName: 'Example', internalNote: 'hacked' })).body.company.tradingName).toBe('Example');
    expect((await prisma.partnerCompany.findFirstOrThrow()).internalNote).toBe('secret');
    expect((await as(p.id).put('/me/partner-company').send({ legalName: '' })).status).toBe(400);
    expect(JSON.stringify(await prisma.auditLog.findMany())).not.toContain('0105500000000');

    expect((await as(learner.id).get('/me/partner-company')).status).toBe(403);
    expect((await as(learner.id).get(`/admin/partners/${partner.id}/company`)).status).toBe(403);
    expect((await as(admin.id).put('/admin/partners/nope/contract').send({})).status).toBe(404);
  });
});
