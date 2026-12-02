// 2026-12-02: a CDN in front of the api may cache public answers only (lib/cache.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { anon, as, enroll, makeCourse, makeUser, resetDb } from './helpers.js';
import { NO_STORE, PUBLIC_CACHE } from '../src/lib/cache.js';

describe('CDN cache headers', () => {
  beforeEach(resetDb);

  it('public pages are cacheable and the same for every visitor', async () => {
    const c = await makeCourse();
    const u = await makeUser('USER');
    await enroll(u.id, c.id);
    const ins = await makeUser('INSTRUCTOR');

    for (const path of ['/landing', '/courses', '/categories', '/tags', `/courses/${c.slug}`, `/courses/${c.slug}/reviews`, '/instructors', `/instructors/${ins.id}`]) {
      const res = await anon().get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers['cache-control'], path).toBe(PUBLIC_CACHE);
      expect(res.headers['set-cookie'], path).toBeUndefined();
    }

    // A signed-in learner gets the same public answer: nothing personal in a cacheable response.
    const asLearner = await as(u.id).get(`/courses/${c.slug}`);
    expect(asLearner.headers['cache-control']).toBe(PUBLIC_CACHE);
    expect(asLearner.body.viewer).toBeNull();
  });

  it('the viewer version carries the enrolment and is never cached', async () => {
    const c = await makeCourse();
    const u = await makeUser('USER');
    await enroll(u.id, c.id);
    expect((await anon().get(`/courses/${c.slug}/viewer`)).status).toBe(401);
    const res = await as(u.id).get(`/courses/${c.slug}/viewer`);
    expect(res.status).toBe(200);
    expect(res.body.viewer.enrolled).toBe(true);
    expect(res.headers['cache-control']).toBe(NO_STORE);
  });

  it('drafts are hidden from the public route; staff preview them through the viewer route', async () => {
    const ins = await makeUser('INSTRUCTOR');
    const c = await makeCourse({ status: 'DRAFT', ownerId: ins.id });
    const pub = await anon().get(`/courses/${c.slug}`);
    expect(pub.status).toBe(404);
    expect(pub.headers['cache-control']).toBe(NO_STORE); // errors are never cached
    expect((await as(ins.id).get(`/courses/${c.slug}`)).status).toBe(404);
    expect((await as(ins.id).get(`/courses/${c.slug}/viewer`)).status).toBe(200);
  });

  it('personal and admin answers are no-store', async () => {
    const u = await makeUser('USER');
    const admin = await makeUser('ADMIN');
    for (const [who, path] of [[u.id, '/auth/me'], [u.id, '/me/courses'], [u.id, '/notifications'], [admin.id, '/admin/dashboard']] as const) {
      const res = await as(who).get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers['cache-control'], path).toBe(NO_STORE);
    }
  });
});
