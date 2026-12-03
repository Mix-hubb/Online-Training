// API: bank-transfer and USDT slip review.
import { get, post } from '../client';

export interface SlipRow {
  slipId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reason: string | null;
  txHash: string | null;
  createdAt: string;
  reviewedAt: string | null;
  url: string;
  /** The learner already paid for this course with another order. */
  alreadyPaid: boolean;
  order: {
    id: string;
    status: string;
    amountMinor: number;
    currency: string;
    method: string | null;
    payNetwork: string | null;
    payAddress: string | null;
    createdAt: string;
    user: { id: string; name: string; email: string };
    course: { id: string; title: string };
  };
}
export const list = (status: 'PENDING' | 'APPROVED' | 'REJECTED' = 'PENDING') => get<SlipRow[]>('/admin/payments/review', { status });
export const approve = (orderId: string) => post(`/admin/payments/${orderId}/approve`);
/** Closes the course for the learner (ban: the whole account too). */
export const reject = (orderId: string, reason: string, ban = false) => post(`/admin/payments/${orderId}/reject`, { reason, ban });
