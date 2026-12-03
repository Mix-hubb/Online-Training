// A transfer opens the course when the slip is uploaded and an admin checks the money afterwards (2026-12-03).
// A wrong slip closes the course again: Enrollment.suspendedAt. Progress is kept, and paying or a new slip reopens it.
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
