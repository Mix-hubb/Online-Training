// Wire transfer (SWIFT) details for payouts (2026-12-01). Instructors and partners enter their own; admins read
// them when they transfer the money and then "Mark as paid" (POST /admin/revenue/payouts).
//   GET /me/payout-account   (INSTRUCTOR or PARTNER)  -> { account: PayoutAccountView | null }
//   PUT /me/payout-account   (INSTRUCTOR or PARTNER)  { accountHolderName, beneficiaryAddress, bankName, bankCountry,
//                                                     swiftBic, accountNumber, bankAddress?, routingCode?, currency?,
//                                                     intermediaryBank?, note? }
//   An instructor's Partner row (where their earnings and payouts live) is created on the first save.
//   Admin read: GET /admin/partners/:id/payout-account (partners.routes.ts, uses payoutAccountOf below).
// The audit log records which fields changed, never the values (they are bank details).
import { Router } from 'express';
import type { PayoutAccount } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { AppError } from '../../lib/errors.js';
import { writeAudit } from '../../lib/audit.js';
import { body } from '../../lib/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { ensureInstructorPartner } from './ledger.service.js';

export const payoutAccountRouter = Router();

const FIELDS = [
  'accountHolderName',
  'beneficiaryAddress',
  'bankName',
  'bankAddress',
  'bankCountry',
  'swiftBic',
  'accountNumber',
  'routingCode',
  'currency',
  'intermediaryBank',
  'note',
] as const;

export type PayoutAccountView = Pick<PayoutAccount, (typeof FIELDS)[number] | 'updatedAt'>;

export function view(a: PayoutAccount | null): PayoutAccountView | null {
  if (!a) return null;
  return Object.fromEntries([...FIELDS, 'updatedAt'].map((k) => [k, a[k as keyof PayoutAccount]])) as PayoutAccountView;
}

/** IBAN check digits (ISO 13616, mod 97). Catches most typos before an admin sends money to a wrong account. */
export function ibanValid(iban: string): boolean {
  const s = iban.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return false;
  const moved = s.slice(4) + s.slice(0, 4);
  let rest = 0;
  for (const ch of moved) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of n) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

const required = (max: number, label: string) => z.string().trim().min(2, `${label} is required`).max(max);
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const accountInput = z
  .object({
    accountHolderName: required(140, 'Account holder name'),
    beneficiaryAddress: required(300, 'Account holder address'),
    bankName: required(140, 'Bank name'),
    bankAddress: optional(300),
    bankCountry: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Bank country must be a 2-letter country code, e.g. TH'),
    swiftBic: z
      .string()
      .transform((v) => v.replace(/\s+/g, '').toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'SWIFT/BIC code must be 8 or 11 letters and digits')),
    accountNumber: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9 -]{3,40}$/, 'Account number / IBAN can use letters, digits, spaces and dashes (4 to 41 characters)'),
    routingCode: optional(40),
    currency: optional(3)
      .transform((v) => (v ? v.toUpperCase() : null))
      .refine((v) => v === null || /^[A-Z]{3}$/.test(v), 'Currency must be a 3-letter code, e.g. USD'),
    intermediaryBank: optional(300),
    note: optional(1000),
  })
  .superRefine((v, ctx) => {
    // Something shaped like an IBAN (2 letters + 2 digits + ...) must have valid check digits.
    const compact = v.accountNumber.replace(/[\s-]+/g, '');
    if (/^[A-Z]{2}\d{2}/.test(compact) && !ibanValid(compact)) {
      ctx.addIssue({ code: 'custom', path: ['accountNumber'], message: 'This IBAN is not valid: please check it' });
    }
  });

/** The caller's Partner row: an instructor's is created on demand (create = true), a partner's must exist. */
async function ownPartner(user: { id: string; name: string; role: string }, create: boolean) {
  if (user.role === 'INSTRUCTOR') {
    if (!create) return prisma.partner.findUnique({ where: { userId: user.id } });
    return ensureInstructorPartner(prisma, user);
  }
  if (user.role === 'PARTNER') {
    const p = await prisma.partner.findUnique({ where: { userId: user.id } });
    if (!p) throw new AppError('NOT_A_PARTNER', 403);
    return p;
  }
  throw new AppError('FORBIDDEN', 403);
}

export async function payoutAccountOf(partnerId: string) {
  return view(await prisma.payoutAccount.findUnique({ where: { partnerId } }));
}

payoutAccountRouter.get(
  '/me/payout-account',
  requireAuth,
  h(async (req, res) => {
    const partner = await ownPartner(req.user!, false);
    res.json({ account: partner ? await payoutAccountOf(partner.id) : null });
  }),
);

payoutAccountRouter.put(
  '/me/payout-account',
  requireAuth,
  h(async (req, res) => {
    const input = body(req, accountInput);
    const partner = await ownPartner(req.user!, true);
    if (!partner) throw new AppError('NOT_A_PARTNER', 403);
    const saved = await prisma.$transaction(async (tx) => {
      const before = await tx.payoutAccount.findUnique({ where: { partnerId: partner.id } });
      const after = await tx.payoutAccount.upsert({
        where: { partnerId: partner.id },
        create: { partnerId: partner.id, ...input },
        update: input,
      });
      const changed = FIELDS.filter((k) => (before?.[k] ?? null) !== (after[k] ?? null));
      if (changed.length) {
        await writeAudit(req.user!.id, before ? 'payout_account.update' : 'payout_account.create', 'PayoutAccount', partner.id, { changed }, tx);
      }
      return after;
    });
    res.json({ account: view(saved) });
  }),
);
