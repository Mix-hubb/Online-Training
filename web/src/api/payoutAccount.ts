// API: the signed-in instructor's or partner's own wire transfer details for payouts (2026-12-01).
import { get, put } from './client';
import type { PayoutAccount, PayoutAccountInput } from '@/types';

export const mine = () => get<{ account: PayoutAccount | null }>('/me/payout-account');
export const save = (input: PayoutAccountInput) => put<{ account: PayoutAccount }>('/me/payout-account', input);
