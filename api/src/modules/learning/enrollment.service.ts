// Enrollment helpers + "My learning" status.
import { isHidden } from '../courses/access.js';
import { isPlayable, lessonLockSelect } from './lock.service.js';
import type { Enrollment } from '@prisma/client';
import { prisma, type Tx } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { config } from '../../config.js';
import { enrolledMail } from '../../mail.js';
import { mailAddressOf, sendMailLater } from '../../lib/mail-outbox.js';

export async function getEnrollmentOrThrow(userId: string, courseId: string) {
  const e = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId }, suspendedAt: null } });
  if (!e) throw new AppError('NOT_ENROLLED', 403);
  return e;
}

/** Creates the enrollment once; a second call returns the existing row, opened again if it was closed. */
export async function ensureEnrollment(userId: string, courseId: string, tx: Tx = prisma): Promise<Enrollment> {
  return tx.enrollment.upsert({
    where: { userId_courseId: { userId, courseId } },
    create: { userId, courseId },
    update: { suspendedAt: null },
  });
}

export async function enrollFree(userId: string, courseId: string) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || isHidden(course.status)) throw new AppError('NOT_FOUND', 404);
  if (course.status !== 'PUBLISHED') throw new AppError('COURSE_UNAVAILABLE', 410);
  if (!course.isFree) throw new AppError('NOT_FREE', 402);
  const existing = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId }, suspendedAt: null } });
  if (existing) throw new AppError('ALREADY_ENROLLED', 409);
  const e = await ensureEnrollment(userId, courseId);
  const to = await mailAddressOf(prisma, userId);
  if (to) sendMailLater(enrolledMail(to, { course: course.title, link: `${config.WEB_URL}/learn/${course.slug}` }));
  return e;
}

export type LearningStatus = 'IN_PROGRESS' | 'READY_FOR_TEST' | 'WAITING_FOR_INSTRUCTOR' | 'LESSONS_RESTARTED' | 'COMPLETED';

export async function myCourses(userId: string) {
  const enrollments = await prisma.enrollment.findMany({
    where: { userId, suspendedAt: null },
    orderBy: { enrolledAt: 'desc' },
    include: {
      course: { select: { id: true, slug: true, title: true, thumbnailUrl: true, status: true, lessons: { select: { ...lessonLockSelect, title: true } }, instructors: { select: { user: { select: { id: true, name: true, avatarUrl: true } } } } } },
      progress: { select: { lessonId: true, cycle: true, completed: true, updatedAt: true } },
      attempts: { select: { cycle: true, status: true } },
      cert: { select: { id: true, number: true } },
    },
  });
  return enrollments.map((e) => {
    const cur = e.progress.filter((p) => p.cycle === e.cycle);
    const done = cur.filter((p) => p.completed).length;
    // Lessons without a playable video cannot be finished, so they do not count (see lock.service).
    const doneIds = new Set(cur.filter((p) => p.completed).map((p) => p.lessonId));
    const total = e.course.lessons.filter((l) => doneIds.has(l.id) || isPlayable(l)).length;
    let status: LearningStatus = 'IN_PROGRESS';
    if (e.status === 'COMPLETED') status = 'COMPLETED';
    else if (e.attempts.some((a) => a.cycle === e.cycle && a.status === 'PENDING_REVIEW')) status = 'WAITING_FOR_INSTRUCTOR';
    else if (total > 0 && done === total) status = 'READY_FOR_TEST';
    else if (e.cycle > 1 && cur.length === 0) status = 'LESSONS_RESTARTED';
    const lastActivity = cur.reduce<Date>((m, p) => (p.updatedAt > m ? p.updatedAt : m), e.enrolledAt);
    const lastLesson = e.course.lessons.find((l) => l.id === e.lastLessonId) ?? null;
    return {
      enrollmentId: e.id,
      course: { id: e.course.id, slug: e.course.slug, title: e.course.title, thumbnailUrl: e.course.thumbnailUrl, status: e.course.status },
      instructors: e.course.instructors.map((i) => i.user), // who a course question goes to
      status,
      cycle: e.cycle,
      completedLessons: done,
      totalLessons: total,
      percent: total ? Math.round((done / total) * 100) : 0,
      lastLesson: lastLesson && { id: lastLesson.id, title: lastLesson.title },
      lastActivity,
      certificate: e.cert,
    };
  });
}
