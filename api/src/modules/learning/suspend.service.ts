// Enrollment.suspendedAt closes a course for one learner and keeps the progress; a confirmed payment opens it again.
// A rejected slip closes a course nothing else pays for (learners who were let in before their transfer was checked).
import type { Tx } from '../../db.js';

/** Closes the course for the learner, unless something else entitles them to it. Returns whether it was closed. */
export async function suspendEnrollment(tx: Tx, userId: string, courseId: string): Promise<boolean> {
  const [course, other] = await Promise.all([
    tx.course.findUniqueOrThrow({ where: { id: courseId }, select: { isFree: true } }),
    tx.order.findFirst({
      where: { userId, courseId, OR: [{ status: 'PAID' }, { status: 'AWAITING_SLIP', slips: { some: { status: 'PENDING' } } }] },
      select: { id: true },
    }),
  ]);
  if (course.isFree || other) return false;
  const n = await tx.enrollment.updateMany({ where: { userId, courseId, suspendedAt: null }, data: { suspendedAt: new Date() } });
  return n.count > 0;
}

/** The lock markOrderPaid, a slip upload and a slip review share: one money step per learner and course at a time. */
export async function lockPurchase(tx: Tx, userId: string, courseId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${userId}:${courseId}`}))`;
}
