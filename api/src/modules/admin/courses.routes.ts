// Course CRUD.
//   GET    /admin/courses?q&status&category&page
//   POST   /admin/courses
//   GET    /admin/courses/:id
//   PATCH  /admin/courses/:id           (details: incl. priceThbMinor, allow4k)
//   POST   /admin/courses/:id/status    { status: DRAFT|PUBLISHED|ARCHIVED }
//   DELETE /admin/courses/:id           (blocked when orders exist: archive instead)
//   GET    /admin/courses/:id/learners
//   GET    /admin/courses/pins          pinned courses in pinOrder
//   POST   /admin/courses/:id/pin       pin (PUBLISHED only), added at the end
//   DELETE /admin/courses/:id/pin
//   PUT    /admin/courses/pins          { ids } new order of the pinned courses (same set)
// Pins are admin-only, no limit. Leaving PUBLISHED clears the pin.
//   GET    /admin/courses/:id/intro  (signed introduction video URL, any status: admins review it before publishing)
//   POST   /admin/courses/:id/intro-upload-init
// 2026-11-27: instructors own the courses they create. This router is mounted under /admin AND /instructor;
// every handler checks access (modules/courses/access.ts):
//   POST   {base}/courses                 INSTRUCTOR only: new DRAFT owned by them (admins no longer create courses)
//   POST   {base}/courses/:id/status      owner: DRAFT -> IN_REVIEW (send for review), IN_REVIEW -> DRAFT (take back),
//                                         PUBLISHED -> DRAFT | ARCHIVED, ARCHIVED -> PUBLISHED (approved before) | DRAFT
//   POST   /admin/courses/:id/approve     ADMIN: IN_REVIEW -> PUBLISHED, owner notified
//   POST   /admin/courses/:id/reject      ADMIN { reason }: IN_REVIEW -> DRAFT with reviewNote, owner notified
//   POST   /admin/courses/:id/transfer    ADMIN { userId }: give an older course without an owner to an approved
//                                         instructor (2026-11-30). They then manage all of it; going public needs review.
// Going public (review, approve, publish) needs: a summary, lessons that all have a ready video, and a final test with
// a question. A course with learners (or a transfer slip being checked) cannot go back to DRAFT: archive it instead.
// Older courses without an owner stay fully admin-managed (status changes as before) until transferred.
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body, query, httpUrl } from '../../lib/validate.js';
import { writeAudit } from '../../lib/audit.js';
import { paged, parsePage } from '../../lib/pagination.js';
import { uniqueCourseSlug } from '../../lib/slug.js';
import { video } from '../../providers/video/index.js';
import { courseLearners } from '../learning/learners.service.js';
import { STRIPE_MIN } from '../payments/checkout-methods.js';
import { notify, notifyAdmins } from '../../lib/notify.js';
import { assertAdmin, assertCourse, isHidden } from '../courses/access.js';
import { isPlayable } from '../learning/lock.service.js';

export const coursesAdminRouter = Router();

const money = z.number().int().min(0).max(100_000_000);

const courseFields = z.object({
  title: z.string().trim().min(1).max(150),
  summary: z.string().trim().max(300).default(''),
  description: z.string().max(20000).default(''),
  outcomes: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  thumbnailUrl: httpUrl.nullable().optional(),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
  categoryId: z.string().nullable().optional(),
  tagIds: z.array(z.string()).max(20).optional(),
  isFree: z.boolean().default(true),
  priceMinor: money.default(0),
  priceThbMinor: money.nullable().optional(),
  allow4k: z.boolean().default(false),
  slug: z.string().trim().min(1).max(90).regex(/^[a-z0-9฀-๿-]+$/).optional(),
});

function checkPrice(c: { isFree?: boolean; priceMinor?: number; priceThbMinor?: number | null }) {
  if (c.isFree === false && !(c.priceMinor && c.priceMinor > 0) && !(c.priceThbMinor && c.priceThbMinor > 0)) {
    throw new AppError('VALIDATION_FAILED', 400, 'A paid course needs a USD or THB price');
  }
  if (c.isFree === false) {
    // Stripe refuses smaller charges (minimum charge amounts: USD 0.50, THB 10), so a lower price could never be paid by card or PromptPay.
    if (c.priceMinor && c.priceMinor < STRIPE_MIN.usd) throw new AppError('VALIDATION_FAILED', 400, 'The USD price must be at least $0.50 (the smallest card payment)');
    if (c.priceThbMinor && c.priceThbMinor < STRIPE_MIN.thb) throw new AppError('VALIDATION_FAILED', 400, 'The THB price must be at least ฿10 (the smallest card or PromptPay payment)');
  }
}

/** Throws when learners could not finish the course: no lessons, a lesson without a ready video, no final test. */
async function assertPublishable(courseId: string) {
  const c = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    include: { lessons: { orderBy: { order: 'asc' } }, quiz: { select: { questions: { select: { type: true } } } } },
  });
  const fail = (msg: string) => new AppError('VALIDATION_FAILED', 400, msg);
  if (!c.lessons.length) throw fail('Add at least one lesson before publishing');
  if (!c.summary.trim()) throw fail('Add a short summary before publishing');
  const bad = c.lessons.find((l) => !isPlayable(l));
  if (bad) throw fail(`Lesson ${bad.order} "${bad.title}" has no ready video. Upload one and wait until it shows Ready.`);
  if (!c.quiz?.questions.length) throw fail('Add a final test with at least one question. Without it learners cannot finish the course or get a certificate.');
  // Only instructors grade written answers: without one, learners would wait forever.
  if (c.quiz.questions.some((q) => q.type === 'ESSAY') && !(await prisma.courseInstructor.count({ where: { courseId, user: { role: 'INSTRUCTOR' } } }))) {
    throw fail('The final test has written questions. Assign an instructor to grade them first; admins cannot grade.');
  }
}

async function loadFull(id: string) {
  const c = await prisma.course.findUnique({
    where: { id },
    include: {
      category: true,
      tags: { include: { tag: true } },
      lessons: { orderBy: { order: 'asc' }, include: { renditions: true } },
      quiz: { include: { questions: { orderBy: { order: 'asc' }, include: { options: { orderBy: { id: 'asc' } } } } } },
      instructors: { include: { user: { select: { id: true, name: true, email: true } } } },
      owner: { select: { id: true, name: true, email: true } },
      _count: { select: { enrollments: true, orders: true } },
    },
  });
  if (!c) throw new AppError('NOT_FOUND', 404);
  return { ...c, tags: c.tags.map((t) => t.tag) };
}

coursesAdminRouter.get(
  '/courses',
  h(async (req, res) => {
    const q = query(
      req,
      z.object({ q: z.string().optional(), status: z.enum(['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED']).optional(), category: z.string().optional() }).passthrough(),
    );
    const p = parsePage(req.query);
    const me = req.user!;
    const where: Prisma.CourseWhereInput = {
      ...(me.role === 'ADMIN' ? {} : { OR: [{ ownerId: me.id }, { instructors: { some: { userId: me.id } } }] }),
      ...(q.status ? { status: q.status } : {}),
      ...(q.category ? { categoryId: q.category } : {}),
      ...(q.q ? { title: { contains: q.q, mode: 'insensitive' } } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.course.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: p.skip,
        take: p.take,
        include: { category: { select: { name: true } }, owner: { select: { id: true, name: true } }, _count: { select: { lessons: true, enrollments: { where: { suspendedAt: null } } } } },
      }),
      prisma.course.count({ where }),
    ]);
    res.json(
      paged(
        rows.map((c) => ({
          id: c.id,
          slug: c.slug,
          title: c.title,
          status: c.status,
          isFree: c.isFree,
          priceMinor: c.priceMinor,
          priceThbMinor: c.priceThbMinor,
          thumbnailUrl: c.thumbnailUrl,
          category: c.category?.name ?? null,
          lessons: c._count.lessons,
          learners: c._count.enrollments,
          updatedAt: c.updatedAt,
          pinOrder: c.pinOrder,
          owner: c.owner,
          submittedAt: c.submittedAt,
        })),
        total,
        p,
      ),
    );
  }),
);

coursesAdminRouter.post(
  '/courses',
  h(async (req, res) => {
    if (req.user!.role !== 'INSTRUCTOR') throw new AppError('FORBIDDEN', 403, 'Courses are created by instructors');
    const input = body(req, courseFields);
    checkPrice(input);
    const { tagIds, slug, ...data } = input;
    const course = await prisma.course.create({
      data: {
        ...data,
        status: 'DRAFT',
        ownerId: req.user!.id,
        // The owner is also a member, so everything that checks CourseInstructor (grading, chat, learners) works.
        instructors: { create: { userId: req.user!.id, assignedBy: req.user!.id } },
        priceMinor: data.isFree ? 0 : data.priceMinor,
        priceThbMinor: data.isFree ? null : (data.priceThbMinor ?? null),
        slug: await uniqueCourseSlug(slug ?? data.title),
        tags: tagIds?.length ? { create: tagIds.map((tagId) => ({ tagId })) } : undefined,
      },
    });
    await writeAudit(req.user!.id, 'course.create', 'Course', course.id, input);
    res.status(201).json(await loadFull(course.id));
  }),
);

const pinnedList = () =>
  prisma.course.findMany({
    where: { pinOrder: { not: null } },
    orderBy: { pinOrder: 'asc' },
    select: { id: true, slug: true, title: true, status: true, thumbnailUrl: true, pinOrder: true },
  });

coursesAdminRouter.get(
  '/courses/pins',
  h(async (req, res) => {
    assertAdmin(req.user);
    res.json(await pinnedList());
  }),
);

coursesAdminRouter.put(
  '/courses/pins',
  h(async (req, res) => {
    assertAdmin(req.user);
    const { ids } = body(req, z.object({ ids: z.array(z.string().min(1)).max(500) }));
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('course_pins'))`;
      const current = await tx.course.findMany({ where: { pinOrder: { not: null } }, select: { id: true } });
      const same = new Set(ids).size === ids.length && ids.length === current.length && current.every((c) => ids.includes(c.id));
      if (!same) throw new AppError('VALIDATION_FAILED', 409, 'The pinned list changed. Reload and try again.');
      for (let i = 0; i < ids.length; i++) await tx.course.update({ where: { id: ids[i] }, data: { pinOrder: i + 1 } });
      await writeAudit(req.user!.id, 'course.pin_order', 'Course', null, { ids }, tx);
    });
    res.json(await pinnedList());
  }),
);

coursesAdminRouter.post(
  '/courses/:id/pin',
  h(async (req, res) => {
    assertAdmin(req.user);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('course_pins'))`;
      const c = await tx.course.findUnique({ where: { id: req.params.id }, select: { id: true, status: true, pinOrder: true } });
      if (!c) throw new AppError('NOT_FOUND', 404);
      if (c.status !== 'PUBLISHED') throw new AppError('VALIDATION_FAILED', 400, 'Only published courses can be pinned');
      if (c.pinOrder !== null) return;
      const last = await tx.course.aggregate({ _max: { pinOrder: true } });
      await tx.course.update({ where: { id: c.id }, data: { pinOrder: (last._max.pinOrder ?? 0) + 1 } });
      await writeAudit(req.user!.id, 'course.pin', 'Course', c.id, {}, tx);
    });
    res.json(await pinnedList());
  }),
);

coursesAdminRouter.delete(
  '/courses/:id/pin',
  h(async (req, res) => {
    assertAdmin(req.user);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('course_pins'))`;
      const c = await tx.course.findUnique({ where: { id: req.params.id }, select: { id: true, pinOrder: true } });
      if (!c) throw new AppError('NOT_FOUND', 404);
      if (c.pinOrder === null) return;
      await tx.course.update({ where: { id: c.id }, data: { pinOrder: null } });
      await writeAudit(req.user!.id, 'course.unpin', 'Course', c.id, {}, tx);
    });
    res.json(await pinnedList());
  }),
);

coursesAdminRouter.get(
  '/courses/:id/intro',
  h(async (req, res) => {
    await assertCourse(req.user, req.params.id, 'view');
    const c = await prisma.course.findUnique({ where: { id: req.params.id }, select: { introVideoId: true } });
    if (!c?.introVideoId) throw new AppError('NOT_FOUND', 404);
    res.json({ url: await video.getSignedPlaybackUrl(c.introVideoId, 2 * 3600) });
  }),
);

coursesAdminRouter.get(
  '/courses/:id',
  h(async (req, res) => {
    await assertCourse(req.user, req.params.id, 'view');
    res.json(await loadFull(req.params.id));
  }),
);

coursesAdminRouter.patch(
  '/courses/:id',
  h(async (req, res) => {
    const input = body(req, courseFields.partial());
    const before = await assertCourse(req.user, req.params.id, 'owner');
    checkPrice({ ...before, ...input });
    const { tagIds, slug, ...data } = input;
    const isFree = data.isFree ?? before.isFree;
    await prisma.$transaction(async (tx) => {
      await tx.course.update({
        where: { id: before.id },
        data: {
          ...data,
          ...(isFree ? { priceMinor: 0, priceThbMinor: null } : {}),
          ...(slug && slug !== before.slug ? { slug: await uniqueCourseSlug(slug, before.id) } : {}),
          ...(data.title && !slug && before.status === 'DRAFT' && data.title !== before.title
            ? { slug: await uniqueCourseSlug(data.title, before.id) }
            : {}),
        },
      });
      if (tagIds) {
        await tx.courseTag.deleteMany({ where: { courseId: before.id } });
        if (tagIds.length) await tx.courseTag.createMany({ data: tagIds.map((tagId) => ({ courseId: before.id, tagId })) });
      }
      await writeAudit(req.user!.id, 'course.update', 'Course', before.id, input, tx);
    });
    res.json(await loadFull(before.id));
  }),
);

coursesAdminRouter.post(
  '/courses/:id/status',
  h(async (req, res) => {
    const { status } = body(req, z.object({ status: z.enum(['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'ARCHIVED']) }));
    await assertCourse(req.user, req.params.id, 'owner');
    const c = await prisma.course.findUnique({ where: { id: req.params.id } });
    if (!c) throw new AppError('NOT_FOUND', 404);
    if (c.ownerId) {
      // Instructor-owned: going public always passes an admin review (approve / reject below).
      const allowed: Record<string, string[]> = {
        DRAFT: ['IN_REVIEW'],
        IN_REVIEW: ['DRAFT'],
        PUBLISHED: ['DRAFT', 'ARCHIVED'],
        ARCHIVED: c.publishedAt ? ['PUBLISHED', 'DRAFT'] : ['DRAFT'],
      };
      if (!allowed[c.status]?.includes(status)) {
        throw new AppError('VALIDATION_FAILED', 400, status === 'PUBLISHED' ? 'Send the course for review; an admin publishes it' : `A ${c.status.toLowerCase()} course cannot become ${status.toLowerCase()}`);
      }
    } else if (status === 'IN_REVIEW') {
      throw new AppError('VALIDATION_FAILED', 400, 'Only instructor-owned courses go through review');
    }
    if (status === 'PUBLISHED' || status === 'IN_REVIEW') await assertPublishable(c.id);
    if (status === 'DRAFT' && !isHidden(c.status)) {
      // Learners cannot open a draft, so this would take away a course they already have.
      const [learners, slips] = await Promise.all([
        prisma.enrollment.count({ where: { courseId: c.id } }),
        prisma.paymentSlip.count({ where: { status: 'PENDING', order: { courseId: c.id } } }),
      ]);
      if (learners || slips) {
        throw new AppError('VALIDATION_FAILED', 409, `This course has ${learners ? 'learners' : 'a payment being checked'}, so it cannot go back to draft. Archive it instead: it leaves the site and its learners keep access.`);
      }
    }
    await prisma.course.update({
      where: { id: c.id },
      data: {
        status,
        ...(status === 'IN_REVIEW' ? { submittedAt: new Date(), reviewNote: null } : {}),
        ...(status === 'PUBLISHED' && !c.publishedAt ? { publishedAt: new Date() } : {}),
        ...(status !== 'PUBLISHED' ? { pinOrder: null } : {}), // only PUBLISHED courses stay pinned
      },
    });
    await writeAudit(req.user!.id, 'course.status', 'Course', c.id, { from: c.status, to: status });
    if (status === 'IN_REVIEW') await notifyAdmins(`"${c.title}" is waiting for your approval before it goes public.`, `/admin/courses/${c.id}/preview`);
    res.json(await loadFull(c.id));
  }),
);

coursesAdminRouter.delete(
  '/courses/:id',
  h(async (req, res) => {
    await assertCourse(req.user, req.params.id, 'owner');
    const c = await prisma.course.findUnique({ where: { id: req.params.id }, include: { _count: { select: { orders: true, enrollments: true } } } });
    if (!c) throw new AppError('NOT_FOUND', 404);
    if (c._count.orders > 0 || c._count.enrollments > 0) {
      throw new AppError('VALIDATION_FAILED', 409, 'This course has learners or orders. Archive it instead.');
    }
    await prisma.course.delete({ where: { id: c.id } });
    await writeAudit(req.user!.id, 'course.delete', 'Course', c.id, { title: c.title });
    res.json({ ok: true });
  }),
);

coursesAdminRouter.get(
  '/courses/:id/learners',
  h(async (req, res) => {
    await assertCourse(req.user, req.params.id, 'view');
    res.json(await courseLearners(req.params.id));
  }),
);

coursesAdminRouter.post(
  '/courses/:id/intro-upload-init',
  h(async (req, res) => {
    const c = await assertCourse(req.user, req.params.id, 'content');
    const v = await video.createVideo(`${c.title} - intro`);
    await prisma.course.update({ where: { id: c.id }, data: { introVideoId: v.providerVideoId } });
    await writeAudit(req.user!.id, 'course.intro_upload', 'Course', c.id);
    res.json(v);
  }),
);

coursesAdminRouter.post(
  '/courses/:id/transfer',
  h(async (req, res) => {
    assertAdmin(req.user);
    const { userId } = body(req, z.object({ userId: z.string().min(1) }));
    const c = await prisma.course.findUnique({ where: { id: req.params.id } });
    if (!c) throw new AppError('NOT_FOUND', 404);
    if (c.ownerId) throw new AppError('VALIDATION_FAILED', 409, 'This course already belongs to an instructor');
    const u = await prisma.user.findFirst({
      where: { id: userId, role: 'INSTRUCTOR', status: 'ACTIVE', instructorProfile: { status: 'APPROVED' } },
    });
    if (!u) throw new AppError('VALIDATION_FAILED', 400, 'Pick an approved instructor');
    await prisma.$transaction(async (tx) => {
      // Guarded update: two admins transferring at once cannot both win.
      const n = await tx.course.updateMany({ where: { id: c.id, ownerId: null }, data: { ownerId: u.id } });
      if (n.count !== 1) throw new AppError('VALIDATION_FAILED', 409, 'This course already belongs to an instructor');
      await tx.courseInstructor.upsert({
        where: { courseId_userId: { courseId: c.id, userId: u.id } },
        create: { courseId: c.id, userId: u.id, assignedBy: req.user!.id },
        update: {},
      });
      await notify(u.id, `You now own the course "${c.title}". You can edit everything in it.`, `/instructor/courses/${c.id}`, tx);
      await writeAudit(req.user!.id, 'course.transfer', 'Course', c.id, { to: u.id }, tx);
    });
    res.json(await loadFull(c.id));
  }),
);

// ---- Admin review of instructor courses (2026-11-27) ----

async function inReview(id: string) {
  const c = await prisma.course.findUnique({ where: { id } });
  if (!c) throw new AppError('NOT_FOUND', 404);
  if (c.status !== 'IN_REVIEW') throw new AppError('VALIDATION_FAILED', 409, 'This course is not waiting for review');
  return c;
}

coursesAdminRouter.post(
  '/courses/:id/approve',
  h(async (req, res) => {
    assertAdmin(req.user);
    const c = await inReview(req.params.id);
    await assertPublishable(c.id);
    await prisma.$transaction(async (tx) => {
      await tx.course.update({ where: { id: c.id }, data: { status: 'PUBLISHED', publishedAt: c.publishedAt ?? new Date(), reviewNote: null } });
      if (c.ownerId) await notify(c.ownerId, `Your course "${c.title}" is approved and now public.`, `/courses/${c.slug}`, tx);
      await writeAudit(req.user!.id, 'course.approve', 'Course', c.id, { title: c.title }, tx);
    });
    res.json(await loadFull(c.id));
  }),
);

coursesAdminRouter.post(
  '/courses/:id/reject',
  h(async (req, res) => {
    assertAdmin(req.user);
    const { reason } = body(req, z.object({ reason: z.string().trim().min(1).max(2000) }));
    const c = await inReview(req.params.id);
    await prisma.$transaction(async (tx) => {
      await tx.course.update({ where: { id: c.id }, data: { status: 'DRAFT', reviewNote: reason } });
      if (c.ownerId) await notify(c.ownerId, `Your course "${c.title}" needs changes before it can be published.`, `/instructor/courses/${c.id}`, tx);
      await writeAudit(req.user!.id, 'course.reject', 'Course', c.id, { reason }, tx);
    });
    res.json(await loadFull(c.id));
  }),
);
