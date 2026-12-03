// Revenue share report, CSV, balances, payouts. Spec 15.1.
//   GET  /admin/revenue?from&to&course&partner&currency&status  -> { summary, rows }
//   GET  /admin/revenue.csv
//   GET  /admin/revenue/balances
//   POST /admin/revenue/payouts  { partnerId, currency, reference?, note?, periodFrom?, periodTo?, upTo?, amountMinor? }  (Mark as paid)
//   GET  /admin/revenue/payouts?partner        (each with slipUrl: short-lived link, or null)
//   POST /admin/revenue/payouts/:id/slip  { file }  attach or replace the transfer slip (PDF/JPG/PNG/WebP, 5 MB)
import { Router } from 'express';
import { z } from 'zod';
import { h } from '../../lib/async.js';
import { body, query } from '../../lib/validate.js';
import { markAsPaid } from '../revenue/payout.service.js';
import { prisma } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { writeAudit } from '../../lib/audit.js';
import { fileInput, privateKey } from '../../lib/attachments.js';
import { storage } from '../../providers/storage/index.js';
import { decodeDocument } from '../instructor/profile.service.js';
import { balances, countRows, daily, payoutsOf, reportQuery, revenueRows, summary, TABLE_ROWS, toCsv } from '../revenue/report.service.js';

export const revenueAdminRouter = Router();

revenueAdminRouter.get(
  '/revenue',
  h(async (req, res) => {
    const q = query(req, reportQuery);
    const [s, rows, total, days] = await Promise.all([summary(q), revenueRows(q, TABLE_ROWS), countRows(q), daily(q)]);
    res.json({ summary: s, rows, total, daily: days });
  }),
);

revenueAdminRouter.get(
  '/revenue.csv',
  h(async (req, res) => {
    const csv = toCsv(await revenueRows(query(req, reportQuery)), { includePartner: true });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="revenue.csv"');
    res.send(csv);
  }),
);

revenueAdminRouter.get('/revenue/balances', h(async (_req, res) => res.json(await balances())));

revenueAdminRouter.post(
  '/revenue/payouts',
  h(async (req, res) => {
    const input = body(
      req,
      z.object({
        partnerId: z.string().min(1),
        currency: z.enum(['usd', 'thb']),
        reference: z.string().max(200).optional(),
        note: z.string().max(1000).optional(),
        periodFrom: z.coerce.date().optional(),
        periodTo: z.coerce.date().optional(),
        paidAt: z.coerce.date().optional(),
        upTo: z.coerce.date().optional(),
        amountMinor: z.number().int().positive().optional(),
      }),
    );
    res.status(201).json(await markAsPaid(input, req.user!.id));
  }),
);

revenueAdminRouter.get(
  '/revenue/payouts',
  h(async (req, res) => res.json(await payoutsOf(query(req, z.object({ partner: z.string().optional() })).partner))),
);

revenueAdminRouter.post(
  '/revenue/payouts/:id/slip',
  h(async (req, res) => {
    const { file } = body(req, z.object({ file: fileInput }));
    const payout = await prisma.partnerPayout.findUnique({ where: { id: req.params.id } });
    if (!payout) throw new AppError('NOT_FOUND', 404);
    const f = await decodeDocument(file);
    const key = privateKey(`payout-slips/${payout.partnerId}`, f.ext);
    await storage.putPrivate(key, f.buffer, f.mime);
    await prisma.partnerPayout.update({ where: { id: payout.id }, data: { slipKey: key, slipMime: f.mime } });
    await writeAudit(req.user!.id, payout.slipKey ? 'payout.slip_replace' : 'payout.slip_add', 'PartnerPayout', payout.id, { mime: f.mime, sizeBytes: f.buffer.length });
    const row = (await payoutsOf(payout.partnerId)).find((r) => r.id === payout.id);
    res.status(201).json(row);
  }),
);
