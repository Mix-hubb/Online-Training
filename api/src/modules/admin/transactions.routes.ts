// Payment transactions (2026-12-09): every order, for the admin to see who bought which course, how and when.
//   GET /admin/transactions?status&method&courseId&from&to&q&page   newest first, with buyer + course + latest slip
//   GET /admin/transactions.csv?...same filters                       up to 10,000 rows
//   GET /admin/transactions/:id                                       one order: slips (signed URLs), revenue split, Stripe receipt
//       (a paid Stripe order saved without its receipt link is looked up at Stripe once and saved)
// Read only: approving slips stays on /admin/payments/review.
// Bank transfer / USDT: a slip image is shown here only once an admin approved it (url is null for waiting or rejected slips).
import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { query } from '../../lib/validate.js';
import { paged, parsePage } from '../../lib/pagination.js';
import { AppError } from '../../lib/errors.js';
import { storage } from '../../providers/storage/index.js';
import { csvCell } from '../revenue/report.service.js';
import { receiptFor } from '../payments/webhook.routes.js';

export const transactionsAdminRouter = Router();

const SLIP_URL_TTL = 600;
const day = /^\d{4}-\d{2}-\d{2}$/;
const filters = z
  .object({
    status: z.enum(['PENDING', 'AWAITING_SLIP', 'PAID', 'FAILED']).optional(),
    method: z.enum(['card', 'promptpay', 'bank', 'usdt']).optional(),
    courseId: z.string().optional(),
    from: z.string().regex(day).optional(), // yyyy-mm-dd, inclusive, by order date (UTC)
    to: z.string().regex(day).optional(),
    q: z.string().trim().max(200).optional(),
  })
  .passthrough();

function whereOf(f: z.infer<typeof filters>): Prisma.OrderWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (f.from) createdAt.gte = new Date(`${f.from}T00:00:00.000Z`);
  if (f.to) createdAt.lt = new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 86400000);
  return {
    ...(f.status ? { status: f.status } : {}),
    ...(f.method ? { method: f.method } : {}),
    ...(f.courseId ? { courseId: f.courseId } : {}),
    ...(f.from || f.to ? { createdAt } : {}),
    ...(f.q
      ? {
          OR: [
            { user: { name: { contains: f.q, mode: 'insensitive' } } },
            { user: { email: { contains: f.q, mode: 'insensitive' } } },
            { id: { endsWith: f.q.toLowerCase() } },
            { providerRef: { contains: f.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

const include = {
  user: { select: { id: true, name: true, email: true } },
  course: { select: { id: true, title: true, slug: true } },
  slips: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, txHash: true, createdAt: true, storageKey: true, mime: true } },
} satisfies Prisma.OrderInclude;

type Row = Prisma.OrderGetPayload<{ include: typeof include }>;
/** Short order number shown to learners and admins (last 8 of the id). */
const orderNo = (id: string) => id.slice(-8).toUpperCase();
/** What the admin can quote to the provider or bank: Stripe payment, transfer hash, or our order number. */
const reference = (o: Row) => o.stripePaymentIntentId ?? o.providerRef ?? o.slips[0]?.txHash ?? null;
const approvedUrl = (s: { status: string; storageKey: string } | undefined) => (s?.status === 'APPROVED' ? storage.signedUrl(s.storageKey, SLIP_URL_TTL) : Promise.resolve(null));
const toItem = async (o: Row) => ({
  id: o.id,
  orderNo: orderNo(o.id),
  createdAt: o.createdAt,
  paidAt: o.paidAt,
  status: o.status,
  provider: o.provider,
  method: o.method,
  amountMinor: o.amountMinor,
  currency: o.currency,
  reference: reference(o),
  receiptUrl: o.receiptUrl,
  user: o.user,
  course: o.course,
  slip: o.slips[0] ? { id: o.slips[0].id, status: o.slips[0].status, mime: o.slips[0].mime, url: await approvedUrl(o.slips[0]) } : null,
});

transactionsAdminRouter.get(
  '/transactions',
  h(async (req, res) => {
    const f = query(req, filters);
    const p = parsePage(req.query);
    const where = whereOf(f);
    const [rows, total, sums] = await Promise.all([
      prisma.order.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: p.skip, take: p.take, include }),
      prisma.order.count({ where }),
      prisma.order.groupBy({ by: ['currency'], where: { ...where, status: 'PAID' }, _sum: { amountMinor: true }, _count: { _all: true } }),
    ]);
    res.json({
      ...paged(await Promise.all(rows.map(toItem)), total, p),
      paid: sums.map((s) => ({ currency: s.currency, amountMinor: s._sum.amountMinor ?? 0, count: s._count._all })),
    });
  }),
);

transactionsAdminRouter.get(
  '/transactions.csv',
  h(async (req, res) => {
    const rows = await prisma.order.findMany({ where: whereOf(query(req, filters)), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 10000, include });
    const head = ['date', 'paid_at', 'order', 'buyer', 'email', 'course', 'currency', 'amount', 'method', 'status', 'reference', 'slip'];
    const lines = rows.map((o) =>
      [
        o.createdAt.toISOString(),
        o.paidAt?.toISOString() ?? '',
        orderNo(o.id),
        o.user.name,
        o.user.email,
        o.course.title,
        o.currency.toUpperCase(),
        (o.amountMinor / 100).toFixed(2),
        o.method ?? o.provider.toLowerCase(),
        o.status,
        reference(o),
        o.slips[0]?.status ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
    res.send('\uFEFF' + [head.join(','), ...lines].join('\n') + '\n'); // BOM so Excel reads Thai names
  }),
);

transactionsAdminRouter.get(
  '/transactions/:id',
  h(async (req, res) => {
    const o = await prisma.order.findUnique({
      where: { id: req.params.id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        course: { select: { id: true, title: true, slug: true } },
        slips: { orderBy: { createdAt: 'desc' } },
        revenue: { select: { id: true, amountMinor: true, currency: true, percentBp: true, status: true, kind: true, partner: { select: { name: true } } } },
      },
    });
    if (!o) throw new AppError('NOT_FOUND', 404);
    if (o.status === 'PAID' && o.provider === 'STRIPE' && !o.receiptUrl && o.stripePaymentIntentId) {
      const url = await receiptFor(o.stripePaymentIntentId);
      if (url) o.receiptUrl = (await prisma.order.update({ where: { id: o.id }, data: { receiptUrl: url }, select: { receiptUrl: true } })).receiptUrl;
    }
    const enrollment = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId: o.userId, courseId: o.courseId } }, select: { status: true, enrolledAt: true, suspendedAt: true } });
    res.json({
      ...(await toItem(o)),
      payNetwork: o.payNetwork,
      payAddress: o.payAddress,
      expiresAt: o.expiresAt,
      stripeSessionId: o.stripeSessionId,
      enrollment,
      slips: await Promise.all(
        o.slips.map(async (s) => ({ id: s.id, status: s.status, reason: s.reason, txHash: s.txHash, mime: s.mime, createdAt: s.createdAt, reviewedAt: s.reviewedAt, url: await approvedUrl(s) })),
      ),
      revenue: o.revenue.map((r) => ({ id: r.id, kind: r.kind, partner: r.partner.name, amountMinor: r.amountMinor, currency: r.currency, percentBp: r.percentBp, status: r.status })),
    });
  }),
);
