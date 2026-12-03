// API: revenue report, balances, payouts.
import { download, get, post, qs } from '../client';
import type { FileUpload, Payout, RevenuePoint, RevenueRow, RevenueTotals } from '@/types';

export interface RevenueQuery {
  from?: string;
  to?: string;
  course?: string;
  partner?: string;
  currency?: string;
  status?: string;
  tz?: string;
}
export const report = (q: RevenueQuery) => get<{ summary: RevenueTotals; rows: RevenueRow[]; total: number; daily: RevenuePoint[] }>('/admin/revenue', { ...q });
export const csv = (q: RevenueQuery) => download(`/admin/revenue.csv${qs({ ...q })}`, 'revenue.csv');
export const balances = () => get<{ partnerId: string; partnerName: string; currency: string; outstandingMinor: number; entries: number; upTo: string }[]>('/admin/revenue/balances');
export const markPaid = (p: { partnerId: string; currency: string; reference?: string; note?: string; periodTo?: string; upTo: string; amountMinor: number }) => post<Payout>('/admin/revenue/payouts', p);
export const payouts = (partner?: string) => get<Payout[]>('/admin/revenue/payouts', { partner });
/** Attach or replace the transfer slip: PDF, JPG, PNG or WebP, up to SLIP_MAX_MB. */
export const attachSlip = (payoutId: string, file: FileUpload) => post<Payout>(`/admin/revenue/payouts/${payoutId}/slip`, { file });
export const SLIP_MAX_MB = 5;
export const SLIP_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
