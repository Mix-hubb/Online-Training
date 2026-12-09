// API: payment transactions (every order), read only.
import { download, get, qs } from '../client';
import type { Paged } from '@/types';

export type OrderStatus = 'PENDING' | 'AWAITING_SLIP' | 'PAID' | 'FAILED';
export interface Transaction {
  id: string;
  orderNo: string;
  createdAt: string;
  paidAt: string | null;
  status: OrderStatus;
  provider: 'STRIPE' | 'BANK_TRANSFER' | 'CRYPTO';
  method: string | null;
  amountMinor: number;
  currency: string;
  reference: string | null;
  receiptUrl: string | null;
  user: { id: string; name: string; email: string };
  course: { id: string; title: string; slug: string };
  /** Latest slip. url only once an admin approved it. */
  slip: { id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; mime: string; url: string | null } | null;
}
export interface TransactionDetail extends Transaction {
  payNetwork: string | null;
  payAddress: string | null;
  expiresAt: string | null;
  stripeSessionId: string | null;
  enrollment: { status: string; enrolledAt: string; suspendedAt: string | null } | null;
  slips: { id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; reason: string | null; txHash: string | null; mime: string; createdAt: string; reviewedAt: string | null; url: string | null }[];
  revenue: { id: string; kind: string; partner: string; amountMinor: number; currency: string; percentBp: number; status: string }[];
}
export type TransactionQuery = { status?: string; method?: string; courseId?: string; from?: string; to?: string; q?: string; page?: number };

export const list = (q: TransactionQuery) => get<Paged<Transaction> & { paid: { currency: string; amountMinor: number; count: number }[] }>('/admin/transactions', q);
export const detail = (id: string) => get<TransactionDetail>(`/admin/transactions/${id}`);
export const csv = (q: TransactionQuery) => download(`/admin/transactions.csv${qs({ ...q, page: undefined })}`, 'transactions.csv');
