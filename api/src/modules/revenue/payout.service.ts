// Payouts are RECORDS only (no money transfer). Spec 15.1.
// "Mark as paid" links all UNPAID entries of one partner in one currency (optionally up to periodTo) to a new payout.
// The admin page sends what the admin saw: `upTo` (newest entry in that balance; later sales stay unpaid for the next
// payout) and `amountMinor` (refused with 409 when the sum is different), so nothing is marked paid that was not transferred.
// The payee (the partner's login account) gets a mail after the commit; a partner without an account gets none.
import { config } from '../../config.js';
import { mailDay, payoutMail } from '../../mail.js';
import { formatMoney } from '../../lib/money.js';
import { mailAddressOf, mailAfterCommit, transactionWithMail } from '../../lib/mail-outbox.js';
import { AppError } from '../../lib/errors.js';
import { writeAudit } from '../../lib/audit.js';

export interface PayoutInput {
  partnerId: string;
  currency: string;
  reference?: string;
  note?: string;
  periodFrom?: Date;
  periodTo?: Date;
  paidAt?: Date;
  upTo?: Date;
  amountMinor?: number;
}

export async function markAsPaid(input: PayoutInput, adminId: string) {
  return transactionWithMail(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.partnerId}))`;
    const until = [input.periodTo, input.upTo].filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())[0];
    const where = {
      partnerId: input.partnerId,
      currency: input.currency,
      status: 'UNPAID' as const,
      ...(input.periodFrom || until
        ? { createdAt: { ...(input.periodFrom ? { gte: input.periodFrom } : {}), ...(until ? { lte: until } : {}) } }
        : {}),
    };
    const entries = await tx.revenueEntry.findMany({ where, select: { id: true, amountMinor: true } });
    if (!entries.length) throw new AppError('VALIDATION_FAILED', 400, 'Nothing to pay for this partner and currency');
    const total = entries.reduce((s, e) => s + e.amountMinor, 0);
    if (input.amountMinor !== undefined && input.amountMinor !== total) {
      throw new AppError('VALIDATION_FAILED', 409, `The unpaid balance is now ${formatMoney(total, input.currency)}, not ${formatMoney(input.amountMinor, input.currency)}. Nothing was recorded. Reload the balances and check the transfer.`);
    }
    if (total <= 0) throw new AppError('VALIDATION_FAILED', 400, 'Outstanding balance is not positive');
    const payout = await tx.partnerPayout.create({
      data: {
        partnerId: input.partnerId,
        currency: input.currency,
        totalMinor: total,
        periodFrom: input.periodFrom ?? null,
        periodTo: input.periodTo ?? null,
        paidAt: input.paidAt ?? new Date(),
        reference: input.reference ?? null,
        note: input.note ?? null,
        createdBy: adminId,
      },
    });
    const linked = await tx.revenueEntry.updateMany({
      where: { id: { in: entries.map((e) => e.id) }, status: 'UNPAID' },
      data: { status: 'PAID', payoutId: payout.id },
    });
    if (linked.count !== entries.length) throw new AppError('VALIDATION_FAILED', 409, 'Entries changed, try again');
    await writeAudit(adminId, 'payout.create', 'PartnerPayout', payout.id, { ...input, totalMinor: total, entries: entries.length }, tx);
    const partner = await tx.partner.findUniqueOrThrow({ where: { id: input.partnerId }, include: { user: { select: { role: true } } } });
    const to = partner.userId ? await mailAddressOf(tx, partner.userId) : null;
    if (to) {
      const period =
        payout.periodFrom || payout.periodTo
          ? `${payout.periodFrom ? mailDay(payout.periodFrom) : 'Start'} to ${payout.periodTo ? mailDay(payout.periodTo) : mailDay(payout.paidAt)}`
          : null;
      const page = partner.user?.role === 'INSTRUCTOR' ? '/instructor/earnings' : '/partner/payouts';
      mailAfterCommit(
        tx,
        payoutMail(to, {
          name: partner.name,
          amount: formatMoney(total, payout.currency),
          paidAt: payout.paidAt,
          period,
          reference: payout.reference,
          link: `${config.WEB_URL}${page}`,
        }),
      );
    }
    return payout;
  });
}
