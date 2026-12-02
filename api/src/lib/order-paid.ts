// markOrderPaid(): the ONE path to PAID (Stripe card/PromptPay, bank or USDT slip, dev fake). Spec 15.6.
// In one transaction: order -> PAID (only from PENDING / AWAITING_SLIP / FAILED), Enrollment, ledger entries, notification.
// The receipt mail goes out after the commit; a caller passing its own transaction starts it with transactionWithMail.
// Idempotent: a second call finds the order already PAID and does nothing.
import type { Tx } from '../db.js';
import { config } from '../config.js';
import { receiptMail } from '../mail.js';
import { AppError } from './errors.js';
import { notify } from './notify.js';
import { transferAmount } from '../modules/payments/usdt-wallet.js';
import { mailAddressOf, mailAfterCommit, transactionWithMail } from './mail-outbox.js';
import { ensureEnrollment } from '../modules/learning/enrollment.service.js';
import { onOrderPaid } from '../modules/revenue/ledger.service.js';

export interface PaidInfo {
  stripePaymentIntentId?: string | null;
  receiptUrl?: string | null;
}

export async function markOrderPaid(orderId: string, info: PaidInfo = {}, outer?: Tx): Promise<{ changed: boolean }> {
  const run = async (tx: Tx) => {
    const flipped = await tx.order.updateMany({
      where: { id: orderId, status: { in: ['PENDING', 'AWAITING_SLIP', 'FAILED'] } },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        ...(info.stripePaymentIntentId ? { stripePaymentIntentId: info.stripePaymentIntentId } : {}),
        ...(info.receiptUrl ? { receiptUrl: info.receiptUrl } : {}),
      },
    });
    if (flipped.count === 0) {
      const exists = await tx.order.findUnique({ where: { id: orderId }, select: { id: true } });
      if (!exists) throw new AppError('NOT_FOUND', 404);
      return { changed: false };
    }
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { course: true } });
    await ensureEnrollment(order.userId, order.courseId, tx);
    await onOrderPaid(tx, order);
    await notify(order.userId, `Payment received. You can now start "${order.course.title}".`, `/learn/${order.course.slug}`, tx);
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
    return { changed: true };
  };
  return outer ? run(outer) : transactionWithMail(run);
}
