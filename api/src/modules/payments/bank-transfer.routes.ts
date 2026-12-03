// Bank transfer and USDT transfer with slip upload (requireAuth). Spec 15.6; USDT added 2026-12-02.
//   GET  /payments/bank-details                 (LandingSection "bank"; [placeholders] until the owner provides them)
//   GET  /payments/usdt-wallet                  (network + address, 404 when the admin has not set one)
//   POST /courses/:id/checkout/bank-transfer    -> Order AWAITING_SLIP (THB), reused if one is open
//   An open order keeps its price for 7 days (expiresAt; a rejected slip gives 7 more). After that a slip is refused
//   and a new checkout makes a new order at today's price.
//   POST /courses/:id/checkout/usdt             -> Order AWAITING_SLIP (USD price = USDT to send), reused if one is open
//   POST /orders/:id/slip  { file, txHash? }    (one image <= 5 MB, private storage; txHash for USDT only)
//     The course stays closed until an admin approves the slip (order PAID, enrolled, shares recorded).
//   GET  /orders/:id/slips                      (own slips + short-lived links)
//   POST /orders/:id/cancel                     (own transfer with no slip under review -> FAILED; pick another method)
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { body } from '../../lib/validate.js';
import { decodeImage, fileInput, privateKey } from '../../lib/attachments.js';
import { optimizeImage } from '../../lib/images.js';
import { requireAuth, requireLearner } from '../../middleware/auth.js';
import { storage } from '../../providers/storage/index.js';
import { loadPurchasable, orderView } from './orders.service.js';
import { TRANSFER_TTL_MS, assertNoSlipUnderReview, closeExpired, closeStripeSessions, isExpired, openTransfer } from './open-orders.js';
import { resolveMethod } from './checkout-methods.js';
import { transferAmount, transferPage, usdtWallet } from './usdt-wallet.js';
import { lockPurchase } from '../learning/suspend.service.js';
import { notify, notifyAdmins } from '../../lib/notify.js';

export const bankTransferRouter = Router();
const auth = [requireAuth, requireLearner];

export const BANK_PLACEHOLDER = {
  bankName: '[Bank name]',
  accountName: '[Account name]',
  accountNumber: '[Account number]',
  note: '[Transfer note shown to the learner]',
  placeholder: true,
};

export async function bankDetails() {
  const row = await prisma.landingSection.findUnique({ where: { key: 'bank' } });
  return row ? { ...BANK_PLACEHOLDER, ...(row.content as object), placeholder: false } : BANK_PLACEHOLDER;
}

const SLIP_URL_TTL = 300;

bankTransferRouter.get('/payments/bank-details', ...auth, h(async (_req, res) => res.json(await bankDetails())));

bankTransferRouter.post(
  '/courses/:id/checkout/bank-transfer',
  ...auth,
  h(async (req, res) => {
    const user = req.user!;
    const course = await loadPurchasable(req.params.id, user.id);
    const option = resolveMethod(course, 'bank', 'thb');
    await assertNoSlipUnderReview(user.id, course.id, 'bank');
    const open = await openTransfer(user.id, course.id, 'bank');
    const order =
      open ??
      (await prisma.order.create({
        data: {
          userId: user.id,
          courseId: course.id,
          amountMinor: option.amountMinor,
          currency: 'thb',
          provider: 'BANK_TRANSFER',
          method: 'bank',
          status: 'AWAITING_SLIP',
          expiresAt: new Date(Date.now() + TRANSFER_TTL_MS),
        },
      }));
    res.status(open ? 200 : 201).json({ order: orderView(order), bank: await bankDetails() });
  }),
);

bankTransferRouter.get(
  '/payments/usdt-wallet',
  ...auth,
  h(async (_req, res) => {
    const w = await usdtWallet();
    if (!w) throw new AppError('PAYMENT_METHOD_UNAVAILABLE', 404, 'USDT payments are not set up');
    res.json(w);
  }),
);

bankTransferRouter.post(
  '/courses/:id/checkout/usdt',
  ...auth,
  h(async (req, res) => {
    const user = req.user!;
    const course = await loadPurchasable(req.params.id, user.id);
    const wallet = await usdtWallet();
    const option = resolveMethod(course, 'usdt', 'usd', { usdt: wallet !== null });
    await assertNoSlipUnderReview(user.id, course.id, 'usdt');
    const open = await openTransfer(user.id, course.id, 'usdt');
    const order =
      open ??
      (await prisma.order.create({
        data: {
          userId: user.id,
          courseId: course.id,
          amountMinor: option.amountMinor,
          currency: 'usd',
          provider: 'CRYPTO',
          method: 'usdt',
          status: 'AWAITING_SLIP',
          payNetwork: wallet!.network,
          payAddress: wallet!.address,
          expiresAt: new Date(Date.now() + TRANSFER_TTL_MS),
        },
      }));
    res.status(open ? 200 : 201).json({ order: orderView(order), wallet });
  }),
);

/** Transaction hashes are hex or base58 (letters and digits), sometimes with 0x in front. */
const txHashInput = z
  .string()
  .trim()
  .max(200)
  .regex(/^[A-Za-z0-9]*$/, 'Paste only the transaction hash (letters and digits)')
  .optional();

bankTransferRouter.post(
  '/orders/:id/slip',
  ...auth,
  h(async (req, res) => {
    const { file, txHash } = body(req, z.object({ file: fileInput, txHash: txHashInput }));
    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { slips: true, course: { select: { title: true, slug: true } } } });
    if (!order || order.userId !== req.user!.id) throw new AppError('NOT_FOUND', 404);
    if (order.status !== 'AWAITING_SLIP') throw new AppError('VALIDATION_FAILED', 409, 'This order does not need a slip');
    if (order.slips.some((s) => s.status === 'PENDING')) {
      throw new AppError('VALIDATION_FAILED', 409, 'A slip is already waiting for review');
    }
    if (isExpired(order)) {
      await closeExpired(order.id);
      throw new AppError('VALIDATION_FAILED', 409, 'This order has expired. Start again from the course page. If you already sent the money, upload the same slip to the new order.');
    }
    await assertNoSlipUnderReview(order.userId, order.courseId);
    const img = await optimizeImage(decodeImage(file), 'slip');
    const key = privateKey(`slips/${order.id}`, img.ext);
    await storage.putPrivate(key, img.buffer, img.mime);
    const slip = await prisma.$transaction(async (tx) => {
      await lockPurchase(tx, order.userId, order.courseId);
      // Checked again under the lock: the order may have been cancelled or paid, or another slip sent, during the upload.
      const still = await tx.order.findFirst({
        where: { id: order.id, status: 'AWAITING_SLIP', slips: { none: { status: 'PENDING' } } },
        select: { id: true },
      });
      if (!still) throw new AppError('VALIDATION_FAILED', 409, 'A slip is already waiting for review');
      const created = await tx.paymentSlip.create({
        data: { orderId: order.id, storageKey: key, mime: img.mime, sizeBytes: img.buffer.length, txHash: order.method === 'usdt' && txHash ? txHash : null },
      });
      await notify(order.userId, `We received your slip for "${order.course.title}". You can start the course after our team approves the payment.`, transferPage(order), tx);
      await notifyAdmins(`New payment slip to check: ${transferAmount(order)} for "${order.course.title}".`, '/admin/payments/review', tx);
      return created;
    });
    void closeStripeSessions(order.userId, order.courseId);
    res.status(201).json({ id: slip.id, status: slip.status, txHash: slip.txHash, createdAt: slip.createdAt });
  }),
);

bankTransferRouter.post(
  '/orders/:id/cancel',
  ...auth,
  h(async (req, res) => {
    const order = await prisma.order.findUnique({ where: { id: req.params.id } });
    if (!order || order.userId !== req.user!.id) throw new AppError('NOT_FOUND', 404);
    // Only while nothing is being checked: once a slip waits for review the admin decides.
    const done = await prisma.order.updateMany({
      where: { id: order.id, provider: { in: ['BANK_TRANSFER', 'CRYPTO'] }, status: 'AWAITING_SLIP', slips: { none: { status: 'PENDING' } } },
      data: { status: 'FAILED' },
    });
    if (!done.count) throw new AppError('VALIDATION_FAILED', 409, 'This order can no longer be cancelled');
    res.json({ ok: true });
  }),
);

bankTransferRouter.get(
  '/orders/:id/slips',
  ...auth,
  h(async (req, res) => {
    const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { slips: { orderBy: { createdAt: 'desc' } } } });
    if (!order || order.userId !== req.user!.id) throw new AppError('NOT_FOUND', 404);
    res.json(
      await Promise.all(
        order.slips.map(async (s) => ({
          id: s.id,
          status: s.status,
          reason: s.reason,
          txHash: s.txHash,
          createdAt: s.createdAt,
          reviewedAt: s.reviewedAt,
          url: await storage.signedUrl(s.storageKey, SLIP_URL_TTL),
        })),
      ),
    );
  }),
);
