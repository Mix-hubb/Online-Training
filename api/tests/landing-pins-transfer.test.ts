// 2026-11-30: admins pin instructors on the landing page (listed first on the home page), and give older
// admin-made courses to an instructor, who then manages all of the course.
import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, makeCourse, makeUser, prisma, resetDb } from './helpers.js';

const ids = (r: { body: { items: { id: string }[] } }) => r.body.items.map((i) => i.id);

describe('pinned instructors', () => {
  beforeEach(resetDb);

  it('lists pinned instructors first, in pin order, across pages; only approved ones can be pinned', async () => {
    const admin = await makeUser('ADMIN');
    const all = [];
    for (let i = 0; i < 5; i++) all.push(await makeUser('INSTRUCTOR'));
    const pending = await makeUser('INSTRUCTOR', { instructorStatus: 'PENDING' });
    const byName = [...all].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const [a, b, c, d, e] = byName;

    const opts = await as(admin.id).get('/admin/instructor-options');
    expect(opts.body.map((o: { id: string }) => o.id)).toEqual(byName.map((u) => u.id));
    expect(opts.body[0]).not.toHaveProperty('email');

    const save = (pinnedIds: string[]) =>
      as(admin.id).put('/admin/landing').send({ sections: [{ key: 'instructors', content: { pinnedIds }, isVisible: true, order: 9 }] });
    expect((await save([pending.id])).status).toBe(400);
    expect((await save(['nope'])).status).toBe(400);
    expect((await as(e!.id).put('/admin/landing').send({ sections: [] })).status).toBe(403);
    expect((await save([d!.id, b!.id, d!.id])).status).toBe(200);

    expect(ids(await anon().get('/instructors'))).toEqual([d!.id, b!.id, a!.id, c!.id, e!.id]);
    const p1 = await anon().get('/instructors?pageSize=1&page=1');
    expect(ids(p1)).toEqual([d!.id]);
    expect(p1.body.items[0].pinned).toBe(true);
    expect(p1.body.total).toBe(5);
    expect(ids(await anon().get('/instructors?pageSize=2&page=2'))).toEqual([a!.id, c!.id]);
    expect(ids(await anon().get('/instructors?pageSize=2&page=3'))).toEqual([e!.id]);
    // Search keeps pinned first among the matches.
    expect(ids(await anon().get(`/instructors?q=${encodeURIComponent(b!.name)}`))).toEqual([b!.id]);
  });
});

describe('course transfer', () => {
  beforeEach(resetDb);

  it('an admin gives an older course to an approved instructor, who can then edit lessons', async () => {
    const admin = await makeUser('ADMIN');
    const ins = await makeUser('INSTRUCTOR');
    const pending = await makeUser('INSTRUCTOR', { instructorStatus: 'PENDING' });
    const course = await makeCourse();
    await prisma.courseInstructor.create({ data: { courseId: course.id, userId: ins.id } });
    const lessonId = course.lessons[0]!.id;

    // Before: assigned, but an admin runs the course.
    expect((await as(ins.id).patch(`/instructor/lessons/${lessonId}`).send({ isFreePreview: true })).status).toBe(403);

    expect((await as(ins.id).post(`/admin/courses/${course.id}/transfer`).send({ userId: ins.id })).status).toBe(403);
    expect((await as(admin.id).post(`/admin/courses/${course.id}/transfer`).send({ userId: pending.id })).status).toBe(400);
    const done = await as(admin.id).post(`/admin/courses/${course.id}/transfer`).send({ userId: ins.id });
    expect(done.status).toBe(200);
    expect((await prisma.course.findUniqueOrThrow({ where: { id: course.id } })).ownerId).toBe(ins.id);
    expect((await as(admin.id).post(`/admin/courses/${course.id}/transfer`).send({ userId: ins.id })).status).toBe(409);

    expect((await as(ins.id).patch(`/instructor/lessons/${lessonId}`).send({ isFreePreview: true })).status).toBe(200);
    expect((await as(ins.id).patch(`/instructor/courses/${course.id}`).send({ title: 'Renamed' })).status).toBe(200);
    // The admin no longer edits it.
    expect((await as(admin.id).patch(`/admin/lessons/${lessonId}`).send({ title: 'X' })).status).toBe(403);
    expect(await prisma.notification.count({ where: { userId: ins.id } })).toBe(1);
  });

  it('a new instructor gets the course without being assigned first', async () => {
    const admin = await makeUser('ADMIN');
    const ins = await makeUser('INSTRUCTOR');
    const course = await makeCourse();
    expect((await as(admin.id).post(`/admin/courses/${course.id}/transfer`).send({ userId: ins.id })).status).toBe(200);
    expect(await prisma.courseInstructor.count({ where: { courseId: course.id, userId: ins.id } })).toBe(1);
  });
});
