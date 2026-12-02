// USDT wallet the learners pay into (2026-12-02). Stored as LandingSection key "usdt" (like the bank details,
// never shown on the landing page). Not set: USDT is not offered at checkout.
import { prisma } from '../../db.js';
import { formatMoney } from '../../lib/money.js';

export const USDT_KEY = 'usdt';
/** LandingSection keys that hold payment settings, never landing content: hidden from the landing page and its editor. */
export const SETTINGS_KEYS = ['bank', USDT_KEY];
/** Networks the admin can pick. The learner must send on the same network or the money is lost. */
export const USDT_NETWORKS = ['TRC20 (Tron)', 'BEP20 (BNB Smart Chain)', 'ERC20 (Ethereum)', 'Solana', 'Polygon', 'TON', 'Arbitrum'] as const;

export interface UsdtWallet {
  network: string;
  address: string;
  note: string | null;
}

export async function usdtWallet(): Promise<UsdtWallet | null> {
  const row = await prisma.landingSection.findUnique({ where: { key: USDT_KEY } });
  const c = (row?.content ?? null) as Partial<UsdtWallet> | null;
  if (!c?.network || !c.address) return null;
  return { network: c.network, address: c.address, note: c.note ?? null };
}

/** Web page where the learner sees the transfer details and sends the slip. */
export const transferPage = (o: { id: string; method: string | null }) => (o.method === 'usdt' ? `/checkout/usdt/${o.id}` : `/checkout/bank-transfer/${o.id}`);

/** "29.00 USDT" for a USDT order (the USD price in cents is the number of USDT), else the normal money format. */
export function transferAmount(o: { amountMinor: number; currency: string; method: string | null }): string {
  return o.method === 'usdt' ? `${(o.amountMinor / 100).toFixed(2)} USDT` : formatMoney(o.amountMinor, o.currency);
}
