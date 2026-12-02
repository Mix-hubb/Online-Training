// API: checkout (Stripe card / PromptPay), bank transfer and USDT transfer.
import { get, post } from './client';
import type { BankDetails, Currency, FileUpload, Order, PayMethod, Slip, UsdtWallet } from '@/types';

export const checkout = (courseId: string, method: Exclude<PayMethod, 'bank' | 'usdt'>, currency: Currency) =>
  post<{ orderId: string; url: string }>(`/courses/${courseId}/checkout`, { method, currency });
export const bankDetails = () => get<BankDetails>('/payments/bank-details');
export const startBankTransfer = (courseId: string) => post<{ order: Order; bank: BankDetails }>(`/courses/${courseId}/checkout/bank-transfer`);
export const usdtWallet = () => get<UsdtWallet>('/payments/usdt-wallet');
export const startUsdt = (courseId: string) => post<{ order: Order; wallet: UsdtWallet }>(`/courses/${courseId}/checkout/usdt`);
/** txHash: USDT only, optional. */
export const uploadSlip = (orderId: string, file: FileUpload, txHash?: string) => post<{ id: string }>(`/orders/${orderId}/slip`, { file, ...(txHash ? { txHash } : {}) });
export const slips = (orderId: string) => get<Slip[]>(`/orders/${orderId}/slips`);
/** Cancel a bank or USDT transfer that has no slip under review, so another payment method can be chosen. */
export const cancelBankTransfer = (orderId: string) => post<{ ok: true }>(`/orders/${orderId}/cancel`);
