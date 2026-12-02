// 2026-12-02: admins hear about instructor applications (bell + dashboard); applicants get a mail on approve / reject.
import { beforeEach, describe, expect, it } from 'vitest';
import { mailTest, sentMails } from '../src/mail.js';
import { anon, as, makeUser, prisma, resetDb } from './helpers.js';

const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n').toString('base64');
const EMAIL = 'apply@teach.test';
const apply = () =>
  anon()
    .post('/auth/register-instructor')
    .send({
      name: 'Applicant',
      email: EMAIL,
      password: 'Teach-pass-123',
      phone: '0812345678',
      headline: 'Engineer',
      bio: 'Ten years of work',
      expertise: [],
      documents: [{ title: 'Degree', isPublic: false, file: { name: 'd.pdf', dataBase64: pdf } }],
    });
const verifyToken = () => {
  const m = [...sentMails].reverse().find((x) => x.to === EMAIL && /verify/i.test(x.subject))!;
  return m.text.match(/verify-email\?token=([A-Za-z0-9_-]+)/)![1];
};

describe('instructor application alerts', () => {
  beforeEach(async () => {
    await resetDb();
    sentMails.length = 0;
    mailTest.failNext = 0;
  });

  it('admins get a bell notice once the email is confirmed, and the dashboard counts the application', async () => {
    const admin = await makeUser('ADMIN');
    const admin2 = await makeUser('ADMIN');
    expect((await apply()).status).toBe(201);
    expect(await prisma.notification.count()).toBe(0); // unconfirmed sign-ups do not alert anyone

    expect((await anon().post('/auth/verify-email').send({ token: verifyToken() })).status).toBe(200);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    for (const a of [admin, admin2]) {
      const notes = await prisma.notification.findMany({ where: { userId: a.id } });
      expect(notes).toHaveLength(1);
      expect(notes[0].text).toContain('New instructor application from Applicant');
      expect(notes[0].link).toBe(`/admin/instructors/${user.id}`);
    }
    expect((await as(admin.id).get('/admin/dashboard')).body.instructorsWaiting).toBe(1);

    await as(admin.id).post(`/admin/instructors/${user.id}/approve`);
    expect((await as(admin.id).get('/admin/dashboard')).body.instructorsWaiting).toBe(0);
  });

  it('approve mails the instructor; reject mails the reason; sending again alerts the admins', async () => {
    const admin = await makeUser('ADMIN');
    await apply();
    await anon().post('/auth/verify-email').send({ token: verifyToken() });
    const user = await prisma.user.findUniqueOrThrow({ where: { email: EMAIL } });
    sentMails.length = 0;

    expect((await as(admin.id).post(`/admin/instructors/${user.id}/reject`).send({ reason: 'The degree scan is unreadable' })).status).toBe(200);
    expect(sentMails).toHaveLength(1);
    expect(sentMails[0].to).toBe(EMAIL);
    expect(sentMails[0].subject).toBe('Your instructor application needs changes');
    expect(sentMails[0].text).toContain('Reason: The degree scan is unreadable');
    expect(sentMails[0].text).toContain('/instructor/profile');

    await prisma.notification.deleteMany();
    const resend = await as(user.id).put('/instructor/profile').send({ phone: '0812345678', headline: 'Engineer', bio: 'Better scan added', expertise: [] });
    expect(resend.status).toBe(200);
    const note = await prisma.notification.findFirstOrThrow({ where: { userId: admin.id } });
    expect(note.text).toContain('sent the instructor application again');

    expect((await as(admin.id).post(`/admin/instructors/${user.id}/approve`)).status).toBe(200);
    expect(sentMails).toHaveLength(2);
    expect(sentMails[1].subject).toBe('Your instructor account is approved');
    expect(sentMails[1].text).toContain('/instructor');

    // Approving twice sends nothing more.
    await as(admin.id).post(`/admin/instructors/${user.id}/approve`);
    expect(sentMails).toHaveLength(2);
  });
});
