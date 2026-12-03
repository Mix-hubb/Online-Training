// New passwords must be strong, names must be names, and company email addresses are accepted.
import { beforeEach, describe, expect, it } from 'vitest';
import { email, personName } from '../src/lib/validate.js';
import { PASSWORD, anon, as, makeUser, resetDb } from './helpers.js';

describe('account rules', () => {
  beforeEach(resetDb);

  it('accepts company addresses, refuses broken ones', () => {
    for (const ok of [
      'somchai@hiddenmines.co.th',
      'a.b+courses@mail.sub.company.mining',
      "o'brien@company.com",
      'hr&admin@my-company.io',
      'TEAM_1@Company.CO.UK',
      'user@company.xn--o3cw4h',
      ' padded@company.com ',
    ])
      expect(email.safeParse(ok).success, ok).toBe(true);
    for (const bad of ['', 'plain', 'a@b', '@company.com', 'a@company', 'a b@company.com', 'a..b@company.com', '.a@company.com', 'a.@company.com', 'a@-company.com', 'a@company..com', '<a@company.com>', 'a@company.com,b@c.com'])
      expect(email.safeParse(bad).success, bad).toBe(false);
  });

  it('names: any language, no links or code', () => {
    for (const ok of ['Somchai Jaidee', 'สมชาย ใจดี', "Anne-Marie O'Neil", 'Dr. Lee (Jr.)']) expect(personName.safeParse(ok).success, ok).toBe(true);
    for (const bad of ['', 'A', '123', '<b>Bob</b>', 'http://x.y', 'me@x.com']) expect(personName.safeParse(bad).success, bad).toBe(false);
  });

  it('sign-up refuses weak and personal passwords', async () => {
    const send = (password: string) => anon().post('/auth/register').send({ name: 'Somchai Jaidee', email: 'sj.mine@company.co.th', password });
    for (const bad of ['Ab-1', 'lowercase-1', 'UPPERCASE-1', 'NoNumber-x', 'NoSymbol12', 'With space-1', 'Somchai-123', 'x-SJ.mine-9', `Aa-1${'x'.repeat(80)}`])
      expect((await send(bad)).status, bad).toBe(400);
    expect((await send('Good-pick-42')).status).toBe(201);
  });

  it('changing the password follows the same rules', async () => {
    const u = await makeUser();
    const weak = await as(u.id).post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'simplepass' });
    expect(weak.status).toBe(400);
    expect((await as(u.id).post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'Better-pass-1' })).status).toBe(200);
  });
});
