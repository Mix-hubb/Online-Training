// Order logic shared by checkout routes.
import type { Course, Order, PaymentSlip, Prisma, User } from '@prisma/client';
import { prisma } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { markOrderPaid } from '../../lib/order-paid.js';
import { resolveMethod, STRIPE_MIN, type PayCurrency, type PayMethod } from './checkout-methods.js';
import { assertNoSlipUnderReview, closeStripeSessions, isExpired } from './open-orders.js';
import { stripe } from './stripe.js';
import { isHidden } from '../courses/access.js';

export async function loadPurchasable(courseId: string, userId: string): Promise<Course> {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || isHidden(course.status)) throw new AppError('NOT_FOUND', 404);
  if (course.status !== 'PUBLISHED') throw new AppError('COURSE_UNAVAILABLE', 410);
  if (course.isFree) throw new AppError('VALIDATION_FAILED', 400, 'This course is free, enroll instead');
  const owned = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId }, suspendedAt: null } });
  if (owned) throw new AppError('ALREADY_ENROLLED', 409);
  return course;
}

/** What the order views read besides the order itself: the course, and the newest slip for its review state. */
export const orderInclude = {
  course: { select: { title: true, slug: true, thumbnailUrl: true, category: { select: { name: true } } } },
  slips: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, reason: true, createdAt: true, reviewedAt: true } },
} satisfies Prisma.OrderInclude;

type OrderRow = Order & {
  course?: { title: string; slug: string; thumbnailUrl: string | null; category?: { name: string } | null } | null;
  slips?: Pick<PaymentSlip, 'status' | 'reason' | 'createdAt' | 'reviewedAt'>[];
};

export function orderView(o: OrderRow) {
  return {
    id: o.id,
    status: o.status,
    amountMinor: o.amountMinor,
    currency: o.currency,
    provider: o.provider,
    method: o.method,
    receiptUrl: o.receiptUrl,
    createdAt: o.createdAt,
    paidAt: o.paidAt,
    expiresAt: o.expiresAt,
    expired: isExpired(o),
    payNetwork: o.payNetwork,
    payAddress: o.payAddress,
    course: o.course
      ? { title: o.course.title, slug: o.course.slug, thumbnailUrl: o.course.thumbnailUrl, category: o.course.category?.name ?? null }
      : undefined,
    slip: o.slips?.[0] ? { status: o.slips[0].status, reason: o.slips[0].reason, createdAt: o.slips[0].createdAt, reviewedAt: o.slips[0].reviewedAt } : null,
  };
}

/** Card / PromptPay through Stripe Checkout. Returns the URL to redirect to. */
export async function startCheckout(user: User, courseId: string, method: PayMethod, currency: PayCurrency) {
  const course = await loadPurchasable(courseId, user.id);
  if (method === 'bank' || method === 'usdt') throw new AppError('VALIDATION_FAILED', 400, 'Use the transfer checkout');
  const option = resolveMethod(course, method, currency);

  // Check before creating the order, or every click while Stripe is not set up leaves a stray PENDING order.
  if (!stripe && !config.DEV_FAKE_PAYMENTS) throw new AppError('PAYMENT_METHOD_UNAVAILABLE', 503, 'Card payments are not set up');
  // Stripe refuses charges below its minimum; say so instead of failing inside Stripe (older courses may have a lower price).
  if (option.amountMinor < STRIPE_MIN[currency]) {
    throw new AppError('PAYMENT_METHOD_UNAVAILABLE', 400, 'This price is below the smallest card or PromptPay payment. Choose another payment method.');
  }
  await assertNoSlipUnderReview(user.id, courseId);
  // An older Stripe page for the same course (another tab, another method) must not be paid as well.
  await closeStripeSessions(user.id, courseId);
  const order = await prisma.order.create({
    data: { userId: user.id, courseId, amountMinor: option.amountMinor, currency, provider: 'STRIPE', method },
  });
  const successUrl = `${config.WEB_URL}/checkout/return?session_id={CHECKOUT_SESSION_ID}`;

  if (!stripe) {
    // Local development only: pretend Stripe confirmed the payment.
    const sessionId = `dev_${order.id}`;
    await prisma.order.update({ where: { id: order.id }, data: { stripeSessionId: sessionId } });
    await markOrderPaid(order.id, { receiptUrl: null });
    return { orderId: order.id, url: successUrl.replace('{CHECKOUT_SESSION_ID}', sessionId) };
  }

  let session: Awaited<ReturnType<typeof stripe.checkout.sessions.create>>;
  try {
    session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: [method === 'promptpay' ? 'promptpay' : 'card'],
    customer_email: user.email,
    client_reference_id: order.id,
    metadata: { orderId: order.id },
    payment_intent_data: { metadata: { orderId: order.id } },
    line_items: [
      {
        quantity: 1,
        price_data: { currency, unit_amount: option.amountMinor, product_data: { name: course.title } },
      },
    ],
    success_url: successUrl,
    cancel_url: `${config.WEB_URL}/courses/${course.slug}?checkout=cancelled`,
    });
  } catch (err) {
    // Stripe said no (e.g. PromptPay not turned on in the Stripe account): close the order and give a clear message.
    console.error(`Stripe checkout failed for order ${order.id} (${method}/${currency}):`, err instanceof Error ? err.message : err);
    await prisma.order.update({ where: { id: order.id }, data: { status: 'FAILED' } });
    throw new AppError('PAYMENT_METHOD_UNAVAILABLE', 503, 'This payment method could not be started. Try again or choose another method.');
  }
  await prisma.order.update({ where: { id: order.id }, data: { stripeSessionId: session.id } });
  return { orderId: order.id, url: session.url };
}
