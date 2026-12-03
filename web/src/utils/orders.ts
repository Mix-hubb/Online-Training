// What an order means to the learner, from the order status and the newest transfer slip.
import type { Order } from '@/types';
import { methodLabel } from './format';

export type OrderState = 'paid' | 'checking' | 'rejected' | 'expired' | 'pending' | 'failed';
export interface OrderStateInfo {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  icon: string;
  group: 'paid' | 'waiting' | 'problem';
}
export const ORDER_STATE: Record<OrderState, OrderStateInfo> = {
  paid: { label: 'Paid', tone: 'success', icon: 'mdi-check-circle', group: 'paid' },
  checking: { label: 'Waiting for approval', tone: 'warning', icon: 'mdi-clock-outline', group: 'waiting' },
  pending: { label: 'Waiting for payment', tone: 'warning', icon: 'mdi-clock-outline', group: 'waiting' },
  rejected: { label: 'Slip not accepted', tone: 'danger', icon: 'mdi-alert-circle-outline', group: 'problem' },
  expired: { label: 'Expired', tone: 'neutral', icon: 'mdi-alert-circle-outline', group: 'problem' },
  failed: { label: 'Closed', tone: 'neutral', icon: 'mdi-close-circle-outline', group: 'problem' },
};

export function orderState(o: Order): OrderState {
  if (o.status === 'PAID') return 'paid';
  if (o.status === 'AWAITING_SLIP' && o.slip?.status === 'PENDING') return 'checking';
  if (o.status === 'FAILED') return 'failed';
  if (o.expired) return 'expired';
  if (o.status === 'AWAITING_SLIP' && o.slip?.status === 'REJECTED') return 'rejected';
  return 'pending';
}

/** Short number the learner and the team both see. */
export const orderNo = (o: { id: string }) => o.id.slice(-8).toUpperCase();
export const orderMethod = (o: Order) => (o.method ? (methodLabel[o.method] ?? o.method) : o.provider === 'BANK_TRANSFER' ? 'Bank transfer' : 'Card');
