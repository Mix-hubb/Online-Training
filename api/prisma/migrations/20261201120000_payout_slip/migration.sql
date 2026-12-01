-- 2026-12-01: admins attach the wire transfer slip (PDF or image, private storage) to a payout.
ALTER TABLE "PartnerPayout" ADD COLUMN "slipKey" TEXT;
ALTER TABLE "PartnerPayout" ADD COLUMN "slipMime" TEXT;
