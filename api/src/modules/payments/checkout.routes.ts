// Checkout + orders (requireAuth).
//   POST /courses/:id/checkout  { method: card|promptpay, currency: usd|thb } -> { url }
//   GET  /orders                   (my orders + receiptUrl: paid, or a bank transfer with a slip sent; not checkouts left unfinished)
//   GET  /orders/by-session/:sessionId  (polled after the Stripe redirect until PAID)
//   GET  /orders/:id
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body } from '../../lib/validate.js';
import { requireAuth, requireLearner } from '../../middleware/auth.js';
import { orderInclude, orderView, startCheckout } from './orders.service.js';

export const checkoutRouter = Router();
const auth = [requireAuth, requireLearner];

checkoutRouter.post(
  '/courses/:id/checkout',
  ...auth,
  h(async (req, res) => {
    const input = body(req, z.object({ method: z.enum(['card', 'promptpay']).default('card'), currency: z.enum(['usd', 'thb']).default('usd') }));
    res.status(201).json(await startCheckout(req.user!, req.params.id, input.method, input.currency));
  }),
);

checkoutRouter.get(
  '/orders',
  ...auth,
  h(async (req, res) => {
    // Only real transactions (2026-11-26): opening a checkout and leaving it (Stripe page closed, bank transfer
    // or USDT chosen but no slip sent) is not an order the learner made.
    const rows = await prisma.order.findMany({
      where: { userId: req.user!.id, OR: [{ status: 'PAID' }, { slips: { some: {} } }] },
      orderBy: { createdAt: 'desc' },
      include: orderInclude,
    });
    // Whether the course is open now: a paid course can be closed by an admin.
    const open = new Set(
      (await prisma.enrollment.findMany({ where: { userId: req.user!.id, suspendedAt: null }, select: { courseId: true } })).map((e) => e.courseId),
    );
    res.json(rows.map((o) => ({ ...orderView(o), courseOpen: open.has(o.courseId) })));
  }),
);

checkoutRouter.get(
  '/orders/by-session/:sessionId',
  ...auth,
  h(async (req, res) => {
    const o = await prisma.order.findUnique({
      where: { stripeSessionId: req.params.sessionId },
      include: orderInclude,
    });
    if (!o || o.userId !== req.user!.id) throw new AppError('NOT_FOUND', 404);
    res.json(orderView(o));
  }),
);

checkoutRouter.get(
  '/orders/:id',
  ...auth,
  h(async (req, res) => {
    const o = await prisma.order.findUnique({ where: { id: req.params.id }, include: orderInclude });
    if (!o || o.userId !== req.user!.id) throw new AppError('NOT_FOUND', 404);
    res.json(orderView(o));
  }),
);
