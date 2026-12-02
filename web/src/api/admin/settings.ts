// API: site settings (bank details, USDT wallet).
import { del, get, put } from '../client';
import type { BankDetails, UsdtWallet } from '@/types';

export const bankDetails = () => get<BankDetails>('/admin/settings/bank-details');
export const saveBankDetails = (b: { bankName: string; accountName: string; accountNumber: string; note?: string }) => put<BankDetails>('/admin/settings/bank-details', b);

export interface UsdtSettings {
  wallet: UsdtWallet | null;
  networks: string[];
}
export const usdtWallet = () => get<UsdtSettings>('/admin/settings/usdt-wallet');
export const saveUsdtWallet = (w: { network: string; address: string; note?: string }) => put<UsdtSettings>('/admin/settings/usdt-wallet', w);
export const removeUsdtWallet = () => del<UsdtSettings>('/admin/settings/usdt-wallet');
