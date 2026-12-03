// markOrderPaid(): the ONE path to PAID (Stripe card/PromptPay, bank or USDT slip, dev fake). Spec 15.6.
// In one transaction: order -> PAID (only from PENDING / AWAITING_SLIP / FAILED), Enrollment, ledger entries, notification.
// The receipt mail goes out after the commit; a caller passing its own transaction starts it with transactionWithMail.
// Paying closes the learner's other open orders for the course. If the course was already paid for, the second payment is
// recorded as PAID but gets no revenue shares (it has to go back to the learner) and the admins are told.
// Idempotent: a second call finds the order already PAID and does nothing.
import type { Tx } from '../db.js';
import { config } from '../config.js';
import { receiptMail } from '../mail.js';
import { AppError } from './errors.js';
import { notify, notifyAdmins } from './notify.js';
import { closeStripeSessions } from '../modules/payments/open-orders.js';
import { transferAmount } from '../modules/payments/usdt-wallet.js';
import { mailAddressOf, mailAfterCommit, transactionWithMail } from './mail-outbox.js';
import { ensureEnrollment } from '../modules/learning/enrollment.service.js';
import { lockPurchase } from '../modules/learning/suspend.service.js';
import { onOrderPaid } from '../modules/revenue/ledger.service.js';

export interface PaidInfo {
  stripePaymentIntentId?: string | null;
  receiptUrl?: string | null;
}

export async function markOrderPaid(orderId: string, info: PaidInfo = {}, outer?: Tx): Promise<{ changed: boolean }> {
  let paid: { userId: string; courseId: string } | null = null;
  const run = async (tx: Tx) => {
    const target = await tx.order.findUnique({ where: { id: orderId }, select: { userId: true, courseId: true } });
    if (!target) throw new AppError('NOT_FOUND', 404);
    // One payment of a learner for a course at a time, so two at once cannot both miss the other.
    await lockPurchase(tx, target.userId, target.courseId);
    const flipped = await tx.order.updateMany({
      where: { id: orderId, status: { in: ['PENDING', 'AWAITING_SLIP', 'FAILED'] } },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        ...(info.stripePaymentIntentId ? { stripePaymentIntentId: info.stripePaymentIntentId } : {}),
        ...(info.receiptUrl ? { receiptUrl: info.receiptUrl } : {}),
      },
    });
    if (flipped.count === 0) return { changed: false };
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { course: true } });
    await ensureEnrollment(order.userId, order.courseId, tx);
    const same = { userId: order.userId, courseId: order.courseId, id: { not: order.id } };
    const earlier = await tx.order.findFirst({ where: { ...same, status: 'PAID' }, orderBy: { paidAt: 'asc' } });
    await tx.order.updateMany({ where: { ...same, status: 'AWAITING_SLIP', slips: { none: { status: 'PENDING' } } }, data: { status: 'FAILED' } });
    if (earlier) {
      const ref = (id: string) => id.slice(-8).toUpperCase();
      await notifyAdmins(
        `"${order.course.title}" was paid twice by the same learner: orders ${ref(earlier.id)} and ${ref(order.id)}. Return ${transferAmount(order)} of order ${ref(order.id)}. No revenue shares were recorded for it.`,
        `/admin/courses/${order.courseId}${order.course.ownerId ? '/preview' : ''}`,
        tx,
      );
      await notify(order.userId, `We received a second payment for "${order.course.title}". You only need to pay once: our team will check it.`, '/profile/orders', tx);
    } else {
      await onOrderPaid(tx, order);
      // A transfer opened the course when the slip was uploaded; the others open it now.
      const text =
        order.provider === 'STRIPE' ? `Payment received. You can now start "${order.course.title}".` : `Your payment for "${order.course.title}" is confirmed. Thank you.`;
      await notify(order.userId, text, `/learn/${order.course.slug}`, tx);
    }
    const to = await mailAddressOf(tx, order.userId);
    if (to) {
      mailAfterCommit(
        tx,
        receiptMail(to, {
          course: order.course.title,
          amount: transferAmount(order),
          method: order.method,
          orderId: order.id,
          paidAt: order.paidAt ?? new Date(),
          learnLink: `${config.WEB_URL}/learn/${order.course.slug}`,
          ordersLink: `${config.WEB_URL}/profile/orders`,
          receiptUrl: order.receiptUrl,
        }),
      );
    }
    paid = order;
    return { changed: true };
  };
  if (outer) return run(outer); // the caller closes the Stripe pages after its commit
  const result = await transactionWithMail(run);
  const done = paid as { userId: string; courseId: string } | null;
  if (done) void closeStripeSessions(done.userId, done.courseId);
  return result;
}
