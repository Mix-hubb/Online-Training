// Orders a learner left open for a course (2026-12-03): expired transfers, and not paying twice for one course.
import type { Order } from '@prisma/client';
import { prisma } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { stripe } from './stripe.js';

export const TRANSFER_TTL_MS = 7 * 24 * 3600 * 1000;
/** A Stripe Checkout page closes by itself after 24 h. */
const STRIPE_SESSION_MS = 24 * 3600 * 1000;

/** A transfer nobody sent a slip for in time. A slip waiting for review keeps the order open. */
export const isExpired = (o: Pick<Order, 'status' | 'expiresAt'>, now = new Date()) =>
  o.status === 'AWAITING_SLIP' && o.expiresAt !== null && o.expiresAt < now;

const CLOSABLE = { status: 'AWAITING_SLIP' as const, slips: { none: { status: 'PENDING' as const } } };

/** Closes an expired transfer. False when a slip is being checked (or somebody else already closed it). */
export async function closeExpired(orderId: string): Promise<boolean> {
  const n = await prisma.order.updateMany({ where: { id: orderId, ...CLOSABLE, expiresAt: { lt: new Date() } }, data: { status: 'FAILED' } });
  return n.count > 0;
}

/** The learner's open transfer for this course and method, if it can still be used. An expired one is closed. */
export async function openTransfer(userId: string, courseId: string, method: 'bank' | 'usdt'): Promise<Order | null> {
  const open = await prisma.order.findFirst({ where: { userId, courseId, method, status: 'AWAITING_SLIP' }, orderBy: { createdAt: 'desc' } });
  if (!open) return null;
  return isExpired(open) && (await closeExpired(open.id)) ? null : open;
}

/** No second payment while a transfer slip for the course is being checked. `method`: that transfer itself may be reopened. */
export async function assertNoSlipUnderReview(userId: string, courseId: string, method?: 'bank' | 'usdt') {
  const slip = await prisma.paymentSlip.findFirst({
    where: { status: 'PENDING', order: { userId, courseId, ...(method ? { method: { not: method } } : {}) } },
    select: { id: true },
  });
  if (slip) throw new AppError('VALIDATION_FAILED', 409, 'Your transfer slip for this course is being checked. Wait for the result before paying again.');
}

/**
 * Closes Stripe pages the learner still has open for this course, so they cannot be paid as well.
 * Never throws: Stripe refuses when a page was just paid, and the webhook then handles that payment.
 */
export async function closeStripeSessions(userId: string, courseId: string) {
  if (!stripe) return;
  const open = await prisma.order.findMany({
    where: { userId, courseId, provider: 'STRIPE', status: 'PENDING', stripeSessionId: { not: null }, createdAt: { gt: new Date(Date.now() - STRIPE_SESSION_MS) } },
    select: { id: true, stripeSessionId: true },
  });
  await Promise.all(
    open.map(async (o) => {
      try {
        await stripe!.checkout.sessions.expire(o.stripeSessionId!);
        await prisma.order.updateMany({ where: { id: o.id, status: 'PENDING' }, data: { status: 'FAILED' } });
      } catch (e) {
        console.warn(`Stripe page of order ${o.id} was not closed:`, e instanceof Error ? e.message : e);
      }
    }),
  );
}
