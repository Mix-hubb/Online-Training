// Fixes of 2026-12-03 (project review): account safety, test editing, publishing rules (payments: payment-rules.test.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const google = vi.hoisted(() => ({ email: 'victim@test.local', sub: 'g1' }));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    async verifyIdToken() {
      return { getPayload: () => ({ ...google, email_verified: true, name: 'Victim' }) };
    }
  },
}));

import { config } from '../src/config.js';
import { PASSWORD, anon, as, completeAllLessons, enroll, makeCourse, makeUser, optionIds, prisma, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('accounts', () => {
  it('Google sign-in on a never-verified sign-up drops the password somebody else chose', async () => {
    (config as { GOOGLE_CLIENT_ID: string }).GOOGLE_CLIENT_ID = 'test';
    const pw = 'Attacker-pass-1';
    await anon().post('/auth/register').send({ name: 'Attacker', email: google.email, password: pw });
    const g = await anon().post('/auth/google').send({ credential: 'x'.repeat(20) });
    expect(g.body.user).toMatchObject({ name: 'Victim', hasPassword: false });
    expect((await anon().post('/auth/login').send({ email: google.email, password: pw })).status).toBe(401);
  });

  it('Google sign-in keeps the password of a verified account', async () => {
    (config as { GOOGLE_CLIENT_ID: string }).GOOGLE_CLIENT_ID = 'test';
    await makeUser('USER', { email: google.email });
    await anon().post('/auth/google').send({ credential: 'x'.repeat(20) });
    expect((await anon().post('/auth/login').send({ email: google.email, password: PASSWORD })).status).toBe(200);
  });

  it('signing up again changes nothing once no more mails may be sent', async () => {
    const email = 'limit@test.local';
    for (let i = 1; i <= 3; i++) await anon().post('/auth/register').send({ name: `N${i}`, email, password: `Good-pass-${i}xx` });
    await anon().post('/auth/register').send({ name: 'N4', email, password: 'Other-pass-4xx' });
    expect((await prisma.user.findUniqueOrThrow({ where: { email } })).name).toBe('N3');
  });

  it('changing the password ends other sessions and keeps this one', async () => {
    const u = await makeUser();
    const old = as(u.id);
    const r = await old.post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: 'New-pass-12345' });
    expect(r.status).toBe(200);
    expect((await old.get('/auth/me')).status).toBe(401);
    const cookie = String(r.headers['set-cookie']).split(';')[0];
    expect((await anon().get('/auth/me').set('Cookie', cookie)).status).toBe(200);
  });
});

describe('final test', () => {
  it('editing a question keeps saved answers and the learner can submit', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse();
    const e = await enroll(u.id, c.id);
    await completeAllLessons(e.id);
    const { questionId, right, wrong } = optionIds(c);
    const s = await as(u.id).post(`/courses/${c.id}/quiz/start`);
    const answers = [{ questionId, optionId: right }];
    await as(u.id).put(`/attempts/${s.body.id}/answers`).send({ answers });
    const q = { type: 'MCQ', text: 'Fixed typo', points: 1 };
    const edit = await as(admin.id)
      .patch(`/admin/questions/${questionId}`)
      .send({ ...q, options: [{ id: right, text: 'right!', isCorrect: true }, { text: 'wrong', isCorrect: false }, { text: 'new', isCorrect: false }] });
    expect(edit.body.options.map((o: { id: string }) => o.id)).toEqual(expect.arrayContaining([right, wrong]));
    expect(edit.body.options).toHaveLength(3);
    expect((await prisma.attemptAnswer.findFirstOrThrow({ where: { attemptId: s.body.id } })).optionId).toBe(right);
    const done = await as(u.id).post(`/attempts/${s.body.id}/submit`).send({ answers });
    expect(done.status).toBe(200);
    expect(done.body.attempt.passed).toBe(true);
  });

  it('an option removed during the test does not block the submit', async () => {
    const admin = await makeUser('ADMIN');
    const u = await makeUser();
    const c = await makeCourse();
    const e = await enroll(u.id, c.id);
    await completeAllLessons(e.id);
    const { questionId, right } = optionIds(c);
    const s = await as(u.id).post(`/courses/${c.id}/quiz/start`);
    await as(admin.id).patch(`/admin/questions/${questionId}`).send({ type: 'MCQ', text: 'Q', points: 1, options: [{ text: 'x', isCorrect: true }, { text: 'y', isCorrect: false }] });
    const r = await as(u.id).post(`/attempts/${s.body.id}/submit`).send({ answers: [{ questionId, optionId: right }, { questionId: 'gone', optionId: 'gone' }] });
    expect(r.status).toBe(200);
    expect(r.body.attempt.passed).toBe(false);
  });

  it('saves, changes and grades choice and written answers', async () => {
    const admin = await makeUser('ADMIN');
    const ins = await makeUser('INSTRUCTOR');
    const u = await makeUser();
    const c = await makeCourse({ quiz: { essay: true, passPercent: 100 } });
    // Assigned on purpose: even then an admin must not grade.
    await prisma.courseInstructor.createMany({ data: [ins, admin].map((x) => ({ courseId: c.id, userId: x.id })) });
    const e = await enroll(u.id, c.id);
    await completeAllLessons(e.id);
    const { questionId, right, wrong } = optionIds(c);
    const essay = c.quiz!.questions.find((q) => q.type === 'ESSAY')!.id;
    const s = await as(u.id).post(`/courses/${c.id}/quiz/start`);
    const text = `It's "quoted"\nก ข \\ {json}`;
    await as(u.id).put(`/attempts/${s.body.id}/answers`).send({ answers: [{ questionId, optionId: wrong }, { questionId: essay, essayText: text }] });
    await as(u.id).post(`/attempts/${s.body.id}/submit`).send({ answers: [{ questionId, optionId: right }] });
    const rows = await prisma.attemptAnswer.findMany({ where: { attemptId: s.body.id } });
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.questionId === essay)!.essayText).toBe(text);
    expect(rows.find((r) => r.questionId === questionId)).toMatchObject({ optionId: right, pointsAwarded: 1 });
    const grades = { grades: [{ questionId: essay, points: 1, comment: 'Good' }] };
    expect((await as(admin.id).get('/admin/grading')).status).toBe(404);
    expect((await as(admin.id).post(`/admin/grading/${s.body.id}`).send(grades)).status).toBe(404);
    expect((await as(admin.id).get('/instructor/grading')).status).toBe(403);
    expect((await as(admin.id).get(`/instructor/grading/${s.body.id}`)).status).toBe(403);
    expect((await as(admin.id).post(`/instructor/grading/${s.body.id}`).send(grades)).status).toBe(403);
    expect((await prisma.quizAttempt.findUniqueOrThrow({ where: { id: s.body.id } })).status).toBe('PENDING_REVIEW');
    const g = await as(ins.id).post(`/instructor/grading/${s.body.id}`).send(grades);
    expect(g.status).toBe(200);
    expect(await prisma.attemptAnswer.findFirst({ where: { questionId: essay } })).toMatchObject({ pointsAwarded: 1, adminComment: 'Good' });
    expect(await prisma.auditLog.count({ where: { action: 'attempt.grade', entityId: s.body.id } })).toBe(1);
  });
});

describe('publishing', () => {
  it('sending for review tells the admins; only an admin approves', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const admin = await makeUser('ADMIN');
    const c = await makeCourse({ ownerId: ins.id, status: 'DRAFT' });
    expect((await as(ins.id).post(`/instructor/courses/${c.id}/status`).send({ status: 'IN_REVIEW' })).status).toBe(200);
    expect(await prisma.notification.findMany({ where: { userId: admin.id } })).toMatchObject([{ link: `/admin/courses/${c.id}/preview` }]);
    expect((await as(admin.id).get('/admin/dashboard')).body.coursesWaiting).toBe(1);
    expect((await as(ins.id).post(`/instructor/courses/${c.id}/approve`)).status).toBe(403);
    expect((await as(ins.id).post(`/instructor/courses/${c.id}/status`).send({ status: 'PUBLISHED' })).status).toBe(400);
    expect((await as(admin.id).post(`/admin/courses/${c.id}/approve`)).body.status).toBe('PUBLISHED');
    expect((await as(admin.id).get('/admin/dashboard')).body.coursesWaiting).toBe(0);
  });

  it('a test with written questions needs an instructor to grade it', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const admin = await makeUser('ADMIN');
    const c = await makeCourse({ status: 'DRAFT', quiz: { essay: true } });
    const publish = () => as(admin.id).post(`/admin/courses/${c.id}/status`).send({ status: 'PUBLISHED' });
    expect((await publish()).body.error.message).toContain('Assign an instructor');
    await prisma.courseInstructor.create({ data: { courseId: c.id, userId: ins.id } });
    expect((await publish()).status).toBe(200);
  });

  it('needs a ready video in every lesson and a final test; approve checks again', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const admin = await makeUser('ADMIN');
    const c = await makeCourse({ ownerId: ins.id, status: 'DRAFT' });
    const send = () => as(ins.id).post(`/instructor/courses/${c.id}/status`).send({ status: 'IN_REVIEW' });
    await prisma.lesson.update({ where: { id: c.lessons[1].id }, data: { videoStatus: 'PROCESSING' } });
    expect((await send()).body.error.message).toContain('Lesson 2');
    await prisma.lesson.update({ where: { id: c.lessons[1].id }, data: { videoStatus: 'READY' } });
    expect((await send()).status).toBe(200);
    expect((await as(ins.id).delete(`/instructor/questions/${optionIds(c).questionId}`)).status).toBe(400);
    await prisma.question.deleteMany();
    expect((await as(admin.id).post(`/admin/courses/${c.id}/approve`)).body.error.message).toContain('final test');
  });

  it('a lesson without a video in a public course does not hold back the rest', async () => {
    const u = await makeUser();
    const c = await makeCourse({ lessons: 3 });
    const e = await enroll(u.id, c.id);
    await completeAllLessons(e.id);
    await prisma.lessonProgress.deleteMany({ where: { lessonId: c.lessons[1].id } });
    const learn = async () => (await as(u.id).get(`/courses/${c.slug}/learn`)).body;
    expect((await learn()).quiz.unlocked).toBe(false);
    await prisma.lesson.update({ where: { id: c.lessons[1].id }, data: { bunnyVideoId: null, videoStatus: 'PROCESSING' } });
    const d = await learn();
    expect(d.lessons[2].unlocked).toBe(true);
    expect(d.quiz.unlocked).toBe(true);
    expect((await as(u.id).post(`/courses/${c.id}/quiz/start`)).status).toBe(201);
    expect((await as(u.id).get('/me/courses')).body[0]).toMatchObject({ status: 'READY_FOR_TEST', totalLessons: 2, percent: 100 });
  });

  it('a course with learners cannot go back to draft, but can be archived', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const u = await makeUser();
    const c = await makeCourse({ ownerId: ins.id });
    await enroll(u.id, c.id);
    const set = (status: string) => as(ins.id).post(`/instructor/courses/${c.id}/status`).send({ status });
    expect((await set('DRAFT')).status).toBe(409);
    expect((await set('ARCHIVED')).status).toBe(200);
    expect((await set('DRAFT')).status).toBe(409);
    expect((await as(u.id).get(`/courses/${c.slug}/learn`)).status).toBe(200);
  });

  it('attachments must be web links', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const set = (u: string) => as(admin.id).patch(`/admin/lessons/${c.lessons[0].id}`).send({ attachmentUrls: [u] });
    expect((await set('javascript:alert(1)')).status).toBe(400);
    expect((await set('https://example.com/a.pdf')).status).toBe(200);
  });
});
