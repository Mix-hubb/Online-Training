// Course reviews (spec 17). A learner may review a course once its enrollment is COMPLETED;
// one review per learner per course, editable later. 2026-12-09: a review is public only after an admin approves it
// (PENDING -> VISIBLE); an edit sends it back to PENDING.
import { isHidden } from '../courses/access.js';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { notifyAdmins } from '../../lib/notify.js';

/** "Somchai Jaidee" -> "Somchai J." (public lists never show full names or emails). */
export function publicName(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Learner';
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

type RatingScope = string | { slug: string } | { instructorId: string };

/** Courses learners can see or still own; drafts and courses waiting for approval do not count. */
const openCourse = { status: { in: ['PUBLISHED', 'ARCHIVED'] } } satisfies Prisma.CourseWhereInput;

function visibleReviews(of: RatingScope): Prisma.CourseReviewWhereInput {
  if (typeof of === 'string') return { courseId: of, status: 'VISIBLE' };
  if ('slug' in of) return { course: { slug: of.slug }, status: 'VISIBLE' };
  return { course: { ...openCourse, instructors: { some: { userId: of.instructorId } } }, status: 'VISIBLE' };
}

export interface Rating {
  average: number | null;
  count: number;
}
const toRating = (sum: number, count: number): Rating => ({ average: count ? Math.round((sum / count) * 10) / 10 : null, count });

async function ratingTotals(courseIds: string[]) {
  if (!courseIds.length) return new Map<string, { sum: number; count: number }>();
  const rows = await prisma.courseReview.groupBy({ by: ['courseId'], where: { courseId: { in: courseIds }, status: 'VISIBLE' }, _sum: { rating: true }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.courseId, { sum: r._sum.rating ?? 0, count: r._count._all }]));
}

/** Rating of each course, for cards. */
export async function courseRatings(courseIds: string[]) {
  const totals = await ratingTotals(courseIds);
  return (id: string): Rating => toRating(totals.get(id)?.sum ?? 0, totals.get(id)?.count ?? 0);
}

/** Rating of each instructor: the average of every visible review on all the courses they teach. */
export async function instructorRatings(userIds: string[]) {
  const links = await prisma.courseInstructor.findMany({ where: { userId: { in: userIds }, course: openCourse }, select: { userId: true, courseId: true } });
  const totals = await ratingTotals([...new Set(links.map((l) => l.courseId))]);
  return (id: string): Rating => {
    const own = links.filter((l) => l.userId === id).map((l) => totals.get(l.courseId) ?? { sum: 0, count: 0 });
    return toRating(own.reduce((n, t) => n + t.sum, 0), own.reduce((n, t) => n + t.count, 0));
  };
}

/** Average (1 decimal), count and 1..5 distribution of VISIBLE reviews. */
/** By course id, by slug (so a caller can fetch it together with the course itself), or all courses of one instructor. */
export async function ratingSummary(of: RatingScope) {
  const groups = await prisma.courseReview.groupBy({
    by: ['rating'],
    where: visibleReviews(of),
    _count: { _all: true },
  });
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let count = 0;
  let sum = 0;
  for (const g of groups) {
    const r = g.rating as 1 | 2 | 3 | 4 | 5;
    if (!(r in distribution)) continue;
    distribution[r] = g._count._all;
    count += g._count._all;
    sum += r * g._count._all;
  }
  return { ...toRating(sum, count), distribution };
}

async function visibleCourse(slug: string) {
  const c = await prisma.course.findUnique({ where: { slug }, select: { id: true, status: true } });
  if (!c || isHidden(c.status)) throw new AppError('NOT_FOUND', 404);
  return c;
}

interface PageInput {
  skip: number;
  take: number;
  page: number;
  pageSize: number;
}

export async function listPublic(slug: string, p: PageInput) {
  return reviewPage((await visibleCourse(slug)).id, p);
}

/** Reviews on every course an approved instructor teaches, newest first. */
export async function listForInstructor(instructorId: string, p: PageInput) {
  const found = await prisma.user.count({ where: { id: instructorId, role: 'INSTRUCTOR', status: 'ACTIVE', instructorProfile: { status: 'APPROVED' } } });
  if (!found) throw new AppError('NOT_FOUND', 404);
  return reviewPage({ instructorId }, p);
}

async function reviewPage(of: RatingScope, p: PageInput) {
  const where = visibleReviews(of);
  const [rows, total, summary] = await Promise.all([
    prisma.courseReview.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: p.skip,
      take: p.take,
      select: { id: true, rating: true, body: true, createdAt: true, updatedAt: true, user: { select: { name: true } }, course: { select: { title: true, slug: true } } },
    }),
    prisma.courseReview.count({ where }),
    ratingSummary(of),
  ]);
  return {
    summary,
    items: rows.map((r) => ({ id: r.id, rating: r.rating, body: r.body, createdAt: r.createdAt, edited: r.updatedAt.getTime() - r.createdAt.getTime() > 1000, author: publicName(r.user.name), course: r.course })),
    total,
    page: p.page,
    pageSize: p.pageSize,
    pages: Math.max(1, Math.ceil(total / p.pageSize)),
  };
}

/** What the signed-in learner may do for this course, plus their own review (any status). */
export async function myReview(userId: string, courseId: string) {
  const [enrollment, review] = await Promise.all([
    prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } }, select: { status: true, suspendedAt: true } }),
    prisma.courseReview.findUnique({
      where: { courseId_userId: { courseId, userId } },
      select: { id: true, rating: true, body: true, status: true, hiddenReason: true, createdAt: true, updatedAt: true },
    }),
  ]);
  // Once written, the review stays editable even if the learner later restarts the course.
  return { canReview: !enrollment?.suspendedAt && (enrollment?.status === 'COMPLETED' || Boolean(review)), review };
}

export async function upsertMine(userId: string, courseId: string, input: { rating: number; body: string }) {
  const { canReview } = await myReview(userId, courseId);
  if (!canReview) {
    const exists = await prisma.course.count({ where: { id: courseId } });
    if (!exists) throw new AppError('NOT_FOUND', 404);
    throw new AppError('NOT_COMPLETED', 403);
  }
  // 2026-12-09: a new review, and every edit of one (approved or turned down), waits for an admin again.
  const before = await prisma.courseReview.findUnique({ where: { courseId_userId: { courseId, userId } }, select: { id: true } });
  const review = await prisma.courseReview.upsert({
    where: { courseId_userId: { courseId, userId } },
    create: { courseId, userId, rating: input.rating, body: input.body, status: 'PENDING' },
    update: { rating: input.rating, body: input.body, status: 'PENDING', hiddenReason: null },
    select: { id: true, rating: true, body: true, status: true, hiddenReason: true, createdAt: true, updatedAt: true, course: { select: { title: true } } },
  });
  await notifyAdmins(`${before ? 'Edited review' : 'New review'} waiting for approval: ${review.course.title}`, '/admin/reviews?status=PENDING');
  const { course: _course, ...mine } = review;
  return mine;
}

export async function deleteMine(userId: string, courseId: string) {
  await prisma.courseReview.deleteMany({ where: { courseId, userId } });
}
