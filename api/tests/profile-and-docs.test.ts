// 2026-12-02 test cases: TID-073 edit own name and photo; TID-074 empty instructor sign-up; TID-081 last document.
import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, enroll, makeCourse, makeUser, pngBase64, prisma, resetDb } from './helpers.js';

const pdf = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n').toString('base64');

describe('own profile (TID-073)', () => {
  beforeEach(resetDb);

  it('saves the name and photo; the new name shows on the certificate', async () => {
    const u = await makeUser();
    const res = await as(u.id).patch('/auth/me').send({ name: '  New Name  ', avatar: { name: 'me.png', dataBase64: pngBase64() } });
    expect(res.status).toBe(200);
    expect(res.body.user.name).toBe('New Name');
    expect(res.body.user.avatarUrl).toEqual(expect.any(String));
    expect((await as(u.id).get('/auth/me')).body.user.name).toBe('New Name');

    const c = await makeCourse();
    const e = await enroll(u.id, c.id);
    const attempt = await prisma.quizAttempt.create({ data: { enrollmentId: e.id, quizId: c.quiz!.id, cycle: 1, status: 'GRADED', passed: true } });
    const cert = await prisma.certificate.create({ data: { number: 'OT-TEST-1', enrollmentId: e.id, attemptId: attempt.id } });
    expect((await anon().get(`/certificates/${cert.number}`)).body.name).toBe('New Name');
  });

  it('removes the photo with null; rejects an empty name, a non-image and an empty body', async () => {
    const u = await makeUser();
    await prisma.user.update({ where: { id: u.id }, data: { avatarUrl: 'https://img.example/a.png' } });
    const removed = await as(u.id).patch('/auth/me').send({ avatar: null });
    expect(removed.status).toBe(200);
    expect(removed.body.user.avatarUrl).toBeNull();
    expect((await as(u.id).patch('/auth/me').send({ name: '   ' })).status).toBe(400);
    expect((await as(u.id).patch('/auth/me').send({ avatar: { name: 'x.pdf', dataBase64: pdf } })).status).toBe(415);
    expect((await as(u.id).patch('/auth/me').send({})).status).toBe(400);
    expect((await anon().patch('/auth/me').send({ name: 'X' })).status).toBe(401);
  });
});

describe('instructor documents (TID-074, TID-081)', () => {
  beforeEach(resetDb);

  it('an empty sign-up is refused by the api too', async () => {
    const r = await anon().post('/auth/register-instructor').send({});
    expect(r.status).toBe(400);
    expect(await prisma.user.count()).toBe(0);
  });

  it('an approved instructor cannot remove the last document', async () => {
    const ins = await makeUser('INSTRUCTOR');
    await prisma.instructorProfile.upsert({
      where: { userId: ins.id },
      create: { userId: ins.id, status: 'APPROVED', phone: '0800000000', headline: 'H', bio: 'B' },
      update: { status: 'APPROVED' },
    });
    const docs = await Promise.all(
      ['a', 'b'].map((k) =>
        prisma.instructorDocument.create({ data: { userId: ins.id, title: k, storageKey: `instructor-docs/${ins.id}/${k}.pdf`, mime: 'application/pdf', sizeBytes: 10 } }),
      ),
    );
    expect((await as(ins.id).delete(`/instructor/profile/documents/${docs[0].id}`)).status).toBe(200);
    const last = await as(ins.id).delete(`/instructor/profile/documents/${docs[1].id}`);
    expect(last.status).toBe(400);
    expect(await prisma.instructorDocument.count({ where: { userId: ins.id } })).toBe(1);
  });

  it('two removals at the same time leave one document', async () => {
    const ins = await makeUser('INSTRUCTOR');
    await prisma.instructorProfile.upsert({
      where: { userId: ins.id },
      create: { userId: ins.id, status: 'APPROVED', phone: '0800000000', headline: 'H', bio: 'B' },
      update: { status: 'APPROVED' },
    });
    const docs = await Promise.all(
      ['a', 'b'].map((k) =>
        prisma.instructorDocument.create({ data: { userId: ins.id, title: k, storageKey: `instructor-docs/${ins.id}/${k}.pdf`, mime: 'application/pdf', sizeBytes: 10 } }),
      ),
    );
    const results = await Promise.all(docs.map((d) => as(ins.id).delete(`/instructor/profile/documents/${d.id}`)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await prisma.instructorDocument.count({ where: { userId: ins.id } })).toBe(1);
  });
});
