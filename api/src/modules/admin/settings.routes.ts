// Site settings. Bank details and the USDT wallet are stored as LandingSection keys "bank" / "usdt" (no settings model).
//   GET/PUT /admin/settings/bank-details  { bankName, accountName, accountNumber, note? }
//   GET/PUT/DELETE /admin/settings/usdt-wallet  { network, address, note? }  (DELETE: stop offering USDT)
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../db.js';
import { h } from '../../lib/async.js';
import { body } from '../../lib/validate.js';
import { writeAudit } from '../../lib/audit.js';
import { bankDetails } from '../payments/bank-transfer.routes.js';
import { USDT_KEY, USDT_NETWORKS, usdtWallet } from '../payments/usdt-wallet.js';

export const settingsAdminRouter = Router();

settingsAdminRouter.get('/settings/bank-details', h(async (_req, res) => res.json(await bankDetails())));

settingsAdminRouter.put(
  '/settings/bank-details',
  h(async (req, res) => {
    const input = body(
      req,
      z.object({
        bankName: z.string().trim().min(1).max(100),
        accountName: z.string().trim().min(1).max(150),
        accountNumber: z.string().trim().min(1).max(50),
        note: z.string().max(500).optional(),
      }),
    );
    await prisma.landingSection.upsert({
      where: { key: 'bank' },
      create: { key: 'bank', content: input, isVisible: false },
      update: { content: input },
    });
    await writeAudit(req.user!.id, 'settings.bank_details', 'LandingSection', 'bank', { bankName: input.bankName });
    res.json(await bankDetails());
  }),
);

settingsAdminRouter.get('/settings/usdt-wallet', h(async (_req, res) => res.json({ wallet: await usdtWallet(), networks: USDT_NETWORKS })));

settingsAdminRouter.put(
  '/settings/usdt-wallet',
  h(async (req, res) => {
    const input = body(
      req,
      z.object({
        network: z.enum(USDT_NETWORKS),
        // Wallet addresses are letters and digits (0x… on Ethereum-style networks, T… on Tron, and so on).
        address: z.string().trim().min(20).max(120).regex(/^[A-Za-z0-9_:-]+$/, 'Paste only the wallet address'),
        note: z.string().trim().max(500).optional(),
      }),
    );
    const content = { network: input.network, address: input.address, note: input.note || null };
    await prisma.landingSection.upsert({
      where: { key: USDT_KEY },
      create: { key: USDT_KEY, content, isVisible: false },
      update: { content },
    });
    await writeAudit(req.user!.id, 'settings.usdt_wallet', 'LandingSection', USDT_KEY, { network: input.network, address: input.address });
    res.json({ wallet: await usdtWallet(), networks: USDT_NETWORKS });
  }),
);

settingsAdminRouter.delete(
  '/settings/usdt-wallet',
  h(async (req, res) => {
    await prisma.landingSection.deleteMany({ where: { key: USDT_KEY } });
    await writeAudit(req.user!.id, 'settings.usdt_wallet_removed', 'LandingSection', USDT_KEY, {});
    res.json({ wallet: null, networks: USDT_NETWORKS });
  }),
);
