// Bank-transfer and USDT slip review. Spec 15.6. Approve and reject each run once (SLIP_ALREADY_REVIEWED).
//   GET  /admin/payments/review?status=PENDING|APPROVED|REJECTED   (alreadyPaid: the learner has another PAID order for the course)
// The course is already open for the learner from the slip upload (2026-12-03); this is the check afterwards.
//   POST /admin/payments/:orderId/approve           money arrived -> markOrderPaid (sale + ledger + receipt mail)
//   POST /admin/payments/:orderId/reject  { reason, ban? } -> course closed (progress kept), learner notified and mailed,
//        a new slip opens it again. ban: true also bans the account (fake slip), without a mail.
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body, query } from '../../lib/validate.js';
import { writeAudit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { markOrderPaid } from '../../lib/order-paid.js';
import { mailAddressOf, mailAfterCommit, transactionWithMail } from '../../lib/mail-outbox.js';
import { lockPurchase, suspendEnrollment } from '../learning/suspend.service.js';
import { setStatus } from './users.routes.js';
import { TRANSFER_TTL_MS, closeStripeSessions } from '../payments/open-orders.js';
import { transferAmount, transferPage } from '../payments/usdt-wallet.js';
import { slipRejectedMail } from '../../mail.js';
import { config } from '../../config.js';
import { storage } from '../../providers/storage/index.js';

export const paymentReviewAdminRouter = Router();

paymentReviewAdminRouter.get(
  '/payments/review',
  h(async (req, res) => {
    const { status } = query(req, z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING') }));
    const slips = await prisma.paymentSlip.findMany({
      where: { status },
      orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' },
      take: 200,
      include: {
        order: {
          include: { user: { select: { id: true, name: true, email: true } }, course: { select: { id: true, title: true } } },
        },
      },
    });
    const paid = await prisma.order.findMany({
      where: { status: 'PAID', userId: { in: slips.map((s) => s.order.userId) }, courseId: { in: slips.map((s) => s.order.courseId) } },
      select: { id: true, userId: true, courseId: true },
    });
    res.json(
      await Promise.all(
        slips.map(async (s) => ({
          slipId: s.id,
          status: s.status,
          reason: s.reason,
          txHash: s.txHash,
          createdAt: s.createdAt,
          reviewedAt: s.reviewedAt,
          url: await storage.signedUrl(s.storageKey, 300),
          alreadyPaid: paid.some((p) => p.id !== s.orderId && p.userId === s.order.userId && p.courseId === s.order.courseId),
          order: {
            id: s.order.id,
            status: s.order.status,
            amountMinor: s.order.amountMinor,
            currency: s.order.currency,
            method: s.order.method,
            payNetwork: s.order.payNetwork,
            payAddress: s.order.payAddress,
            createdAt: s.order.createdAt,
            user: s.order.user,
            course: s.order.course,
          },
        })),
      ),
    );
  }),
);

paymentReviewAdminRouter.post(
  '/payments/:orderId/approve',
  h(async (req, res) => {
    const orderId = req.params.orderId;
    const o = await prisma.order.findUnique({ where: { id: orderId }, select: { userId: true, courseId: true } });
    if (!o) throw new AppError('NOT_FOUND', 404);
    await transactionWithMail(async (tx) => {
      await lockPurchase(tx, o.userId, o.courseId);
      const slip = await tx.paymentSlip.findFirst({ where: { orderId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
      if (!slip) throw new AppError('SLIP_ALREADY_REVIEWED', 409);
      const flipped = await tx.paymentSlip.updateMany({
        where: { id: slip.id, status: 'PENDING' },
        data: { status: 'APPROVED', reviewedBy: req.user!.id, reviewedAt: new Date() },
      });
      if (flipped.count === 0) throw new AppError('SLIP_ALREADY_REVIEWED', 409);
      await markOrderPaid(orderId, {}, tx);
      await writeAudit(req.user!.id, 'payment_slip.approve', 'Order', orderId, { slipId: slip.id }, tx);
    });
    void closeStripeSessions(o.userId, o.courseId);
    res.json({ ok: true });
  }),
);

paymentReviewAdminRouter.post(
  '/payments/:orderId/reject',
  h(async (req, res) => {
    const { reason, ban } = body(req, z.object({ reason: z.string().trim().min(1).max(500), ban: z.boolean().default(false) }));
    const orderId = req.params.orderId;
    const closed = await transactionWithMail(async (tx) => {
      const target = await tx.order.findUnique({ where: { id: orderId }, select: { userId: true, courseId: true } });
      if (!target) throw new AppError('NOT_FOUND', 404);
      await lockPurchase(tx, target.userId, target.courseId);
      const slip = await tx.paymentSlip.findFirst({ where: { orderId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } });
      if (!slip) throw new AppError('SLIP_ALREADY_REVIEWED', 409);
      const flipped = await tx.paymentSlip.updateMany({
        where: { id: slip.id, status: 'PENDING' },
        data: { status: 'REJECTED', reason, reviewedBy: req.user!.id, reviewedAt: new Date() },
      });
      if (flipped.count === 0) throw new AppError('SLIP_ALREADY_REVIEWED', 409);
      // Time to send a new slip, even when the order's own 7 days are over.
      const o = await tx.order.update({ where: { id: orderId }, data: { expiresAt: new Date(Date.now() + TRANSFER_TTL_MS) }, include: { course: true } });
      const courseClosed = await suspendEnrollment(tx, o.userId, o.courseId);
      if (ban) await setStatus(req.user!.id, o.userId, 'BANNED', tx); // before the mail: banned accounts get none
      const page = transferPage(o);
      await notify(o.userId, `Your payment slip for "${o.course.title}" was not accepted${courseClosed ? ', so the course is closed until you send a correct one' : ''}. Reason: ${reason}`, page, tx);
      const to = await mailAddressOf(tx, o.userId);
      if (to) {
        const link = `${config.WEB_URL}${page}`;
        mailAfterCommit(tx, slipRejectedMail(to, { course: o.course.title, amount: transferAmount(o), reason, link, courseClosed }));
      }
      await writeAudit(req.user!.id, 'payment_slip.reject', 'Order', orderId, { slipId: slip.id, reason, courseClosed }, tx);
      return courseClosed;
    });
    res.json({ ok: true, orderId, courseClosed: closed });
  }),
);
