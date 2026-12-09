import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, enroll, makeCourse, makeUser, prisma, resetDb } from './helpers.js';

async function completedLearner(courseId: string, name = 'Somchai Jaidee') {
  const u = await makeUser('USER');
  await prisma.user.update({ where: { id: u.id }, data: { name } });
  const e = await enroll(u.id, courseId);
  await prisma.enrollment.update({ where: { id: e.id }, data: { status: 'COMPLETED', completedAt: new Date() } });
  return u;
}

const approve = (adminId: string, id: string) => as(adminId).patch(`/admin/reviews/${id}`).send({ status: 'VISIBLE' });

describe('course reviews', () => {
  beforeEach(resetDb);

  it('only learners who completed the course can review', async () => {
    const c = await makeCourse();
    const stranger = await makeUser();
    const r1 = await as(stranger.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'Great' });
    expect(r1.status).toBe(403);
    expect(r1.body.error.code).toBe('NOT_COMPLETED');

    const inProgress = await makeUser();
    await enroll(inProgress.id, c.id);
    expect((await as(inProgress.id).get(`/me/courses/${c.id}/review`)).body.canReview).toBe(false);
    expect((await as(inProgress.id).put(`/me/courses/${c.id}/review`).send({ rating: 4, body: 'Ok' })).body.error.code).toBe('NOT_COMPLETED');

    const done = await completedLearner(c.id);
    expect((await as(done.id).get(`/me/courses/${c.id}/review`)).body).toMatchObject({ canReview: true, review: null });
    const ok = await as(done.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: '  Clear and useful.  ' });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ rating: 5, body: 'Clear and useful.', status: 'PENDING' });

    expect((await anon().put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'x' })).status).toBe(401);
  });

  it('one review per learner per course; a second PUT edits it', async () => {
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 3, body: 'First' });
    await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 4, body: 'Edited' });
    const rows = await prisma.courseReview.findMany({ where: { courseId: c.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ rating: 4, body: 'Edited' });
  });

  it('validates rating 1..5 and a non-empty body', async () => {
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    for (const bad of [{ rating: 0, body: 'x' }, { rating: 6, body: 'x' }, { rating: 4.5, body: 'x' }, { rating: 5, body: '   ' }, { rating: 5, body: 'x'.repeat(2001) }]) {
      expect((await as(u.id).put(`/me/courses/${c.id}/review`).send(bad)).status).toBe(400);
    }
  });

  it('public list shows approved reviews with a short name and a summary', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const a = await completedLearner(c.id, 'Somchai Jaidee');
    const b = await completedLearner(c.id, 'Nida');
    const ra = await as(a.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'A' });
    const rb = await as(b.id).put(`/me/courses/${c.id}/review`).send({ rating: 2, body: 'B' });
    expect((await anon().get(`/courses/${c.slug}/reviews`)).body.total).toBe(0); // waiting for approval
    await approve(admin.id, ra.body.id);
    await approve(admin.id, rb.body.id);

    const r = await anon().get(`/courses/${c.slug}/reviews`);
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(2);
    expect(r.body.summary).toMatchObject({ average: 3.5, count: 2, distribution: { 1: 0, 2: 1, 3: 0, 4: 0, 5: 1 } });
    expect(r.body.items.map((i: { author: string }) => i.author).sort()).toEqual(['Nida', 'Somchai J.']);
    expect(JSON.stringify(r.body)).not.toContain('@');

    const detail = await anon().get(`/courses/${c.slug}`);
    expect(detail.body.rating).toEqual({ average: 3.5, count: 2 });
  });

  it('admin approves, hides, shows and deletes; hidden reviews leave the public list and summary', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    const mine = await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 1, body: 'Spam link here' });
    await approve(admin.id, mine.body.id);

    const list = await as(admin.id).get(`/admin/reviews?courseId=${c.id}`);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].user.email).toBeTruthy();

    const hide = await as(admin.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'HIDDEN', reason: 'Spam' });
    expect(hide.body).toMatchObject({ status: 'HIDDEN', hiddenReason: 'Spam' });
    const pub = await anon().get(`/courses/${c.slug}/reviews`);
    expect(pub.body.total).toBe(0);
    expect(pub.body.summary.count).toBe(0);
    expect((await as(admin.id).get('/admin/reviews?status=HIDDEN')).body.total).toBe(1);

    // the learner still sees their own review; editing it sends it back for approval, not to the public list
    expect((await as(u.id).get(`/me/courses/${c.id}/review`)).body.review.status).toBe('HIDDEN');
    const edited = await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 2, body: 'Edited' });
    expect(edited.body.status).toBe('PENDING');
    expect((await anon().get(`/courses/${c.slug}/reviews`)).body.total).toBe(0);

    const show = await as(admin.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'VISIBLE' });
    expect(show.body).toMatchObject({ status: 'VISIBLE', hiddenReason: null });
    expect(show.body.updatedAt).toBe((await prisma.courseReview.findUniqueOrThrow({ where: { id: mine.body.id } })).updatedAt.toISOString());

    expect((await as(admin.id).delete(`/admin/reviews/${mine.body.id}`)).status).toBe(204);
    expect(await prisma.courseReview.count()).toBe(0);

    const actions = (await prisma.auditLog.findMany({ where: { entity: 'CourseReview' }, orderBy: { at: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['review.approve', 'review.hide', 'review.approve', 'review.delete']);
  });

  it('hiding and showing does not mark a review as edited', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    const mine = await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'Fine' });
    await new Promise((r) => setTimeout(r, 1100));
    await approve(admin.id, mine.body.id);
    await as(admin.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'HIDDEN', reason: 'Off topic' });
    await approve(admin.id, mine.body.id);
    expect((await anon().get(`/courses/${c.slug}/reviews`)).body.items[0].edited).toBe(false);
  });

  it('non-admins cannot moderate', async () => {
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    const mine = await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'Mine' });
    expect((await as(u.id).get('/admin/reviews')).body.error.code).toBe('FORBIDDEN');
    expect((await as(u.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'HIDDEN' })).status).toBe(403);
  });

  it('admin stats: average and stars of shown reviews, hidden count, per course', async () => {
    const admin = await makeUser('ADMIN');
    const a = await makeCourse();
    const b = await makeCourse();
    const ids: string[] = [];
    for (const [course, rating] of [[a, 5], [a, 4], [a, 2], [b, 3]] as const) {
      const u = await completedLearner(course.id);
      ids.push((await as(u.id).put(`/me/courses/${course.id}/review`).send({ rating, body: 'Text' })).body.id);
    }
    for (const id of [ids[0], ids[1], ids[3]]) await approve(admin.id, id);
    await as(admin.id).patch(`/admin/reviews/${ids[2]}`).send({ status: 'HIDDEN', reason: 'Rude' });
    const waiting = await completedLearner(a.id);
    await as(waiting.id).put(`/me/courses/${a.id}/review`).send({ rating: 1, body: 'Not checked yet' });
    await prisma.courseReview.update({ where: { id: ids[3] }, data: { createdAt: new Date(Date.now() - 40 * 86400000) } });

    const all = (await as(admin.id).get('/admin/reviews/stats')).body;
    expect(all).toMatchObject({ count: 3, average: 4, hidden: 1, pending: 1, distribution: { 5: 1, 4: 1, 3: 1, 2: 0, 1: 0 } });
    expect(all.last30Days).toEqual({ count: 2, average: 4.5 });
    expect(all.byCourse).toEqual([
      expect.objectContaining({ courseId: a.id, count: 2, average: 4.5, hidden: 1, pending: 1 }),
      expect.objectContaining({ courseId: b.id, count: 1, average: 3, hidden: 0 }),
    ]);

    const one = (await as(admin.id).get(`/admin/reviews/stats?courseId=${b.id}`)).body;
    expect(one).toMatchObject({ count: 1, average: 3, hidden: 0, byCourse: [] });

    const u = await makeUser();
    expect((await as(u.id).get('/admin/reviews/stats')).status).toBe(403);
  });

  it('a review waits for an admin: admins are told, the learner is told the outcome, an edit waits again', async () => {
    const admin = await makeUser('ADMIN');
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    const mine = await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 1, body: 'Terrible' });
    expect(mine.body.status).toBe('PENDING');
    expect((await anon().get(`/courses/${c.slug}`)).body.rating).toEqual({ average: null, count: 0 });
    expect(await prisma.notification.count({ where: { userId: admin.id, link: '/admin/reviews?status=PENDING' } })).toBe(1);

    const waiting = await as(admin.id).get('/admin/reviews?status=PENDING');
    expect(waiting.body).toMatchObject({ total: 1, pending: 1 });

    // turning a review down needs a reason
    expect((await as(admin.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'HIDDEN' })).status).toBe(400);
    const no = await as(admin.id).patch(`/admin/reviews/${mine.body.id}`).send({ status: 'HIDDEN', reason: 'Please keep it about the course' });
    expect(no.body).toMatchObject({ status: 'HIDDEN', hiddenReason: 'Please keep it about the course' });
    const told = await prisma.notification.findFirstOrThrow({ where: { userId: u.id }, orderBy: { createdAt: 'desc' } });
    expect(told.text).toContain('was not published: Please keep it about the course');

    // the learner rewrites it: waiting again, admins told again
    await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 3, body: 'Hard but useful' });
    expect((await prisma.courseReview.findUniqueOrThrow({ where: { id: mine.body.id } })).hiddenReason).toBeNull();
    expect(await prisma.notification.count({ where: { userId: admin.id, text: { startsWith: 'Edited review' } } })).toBe(1);

    await approve(admin.id, mine.body.id);
    expect((await prisma.notification.findFirstOrThrow({ where: { userId: u.id }, orderBy: { createdAt: 'desc' } })).text).toContain('is now on the course page');
    expect((await anon().get(`/courses/${c.slug}/reviews`)).body.total).toBe(1);

    // an approved review that is edited leaves the course page until it is approved again
    await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'Changed my mind' });
    expect((await anon().get(`/courses/${c.slug}/reviews`)).body.total).toBe(0);
  });

  it('a learner can delete their own review', async () => {
    const c = await makeCourse();
    const u = await completedLearner(c.id);
    await as(u.id).put(`/me/courses/${c.id}/review`).send({ rating: 5, body: 'Mine' });
    expect((await as(u.id).delete(`/me/courses/${c.id}/review`)).status).toBe(204);
    expect(await prisma.courseReview.count()).toBe(0);
  });

  it('cards show the course average; an instructor has the average of every review on all their courses', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const [a, b, draft, other] = [await makeCourse(), await makeCourse(), await makeCourse({ status: 'DRAFT' }), await makeCourse()];
    await prisma.courseInstructor.createMany({ data: [a, b, draft].map((c) => ({ courseId: c.id, userId: ins.id })) });
    const review = async (courseId: string, rating: number, status: 'VISIBLE' | 'HIDDEN' = 'VISIBLE') =>
      prisma.courseReview.create({ data: { courseId, userId: (await makeUser()).id, rating, body: `Rated ${rating}`, status } });
    await review(a.id, 5);
    await review(a.id, 4);
    await review(b.id, 2);
    await review(b.id, 1, 'HIDDEN');
    await review(draft.id, 1);
    await review(other.id, 1);

    const cards = (await anon().get('/courses')).body.items as { id: string; rating: unknown }[];
    expect(cards.find((c) => c.id === a.id)!.rating).toEqual({ average: 4.5, count: 2 });
    expect(cards.find((c) => c.id === b.id)!.rating).toEqual({ average: 2, count: 1 });

    const rating = { average: 3.7, count: 3 }; // (5 + 4 + 2) / 3
    expect((await anon().get('/instructors')).body.items[0].rating).toEqual(rating);
    const profile = (await anon().get(`/instructors/${ins.id}`)).body;
    expect(profile.rating).toEqual(rating);
    expect(profile.courses[0].rating.count).toBeGreaterThan(0);

    const list = (await anon().get(`/instructors/${ins.id}/reviews?pageSize=2`)).body;
    expect(list).toMatchObject({ total: 3, pages: 2, summary: rating });
    expect(list.items[0].course.slug).toBe(b.slug);
    expect((await anon().get(`/instructors/${(await makeUser()).id}/reviews`)).status).toBe(404);
  });
});
