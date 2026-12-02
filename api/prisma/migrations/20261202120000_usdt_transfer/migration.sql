-- 2026-12-02: pay in USDT by transfer + slip (like bank transfer). The order keeps the network and address shown;
-- the slip may carry the transaction hash.
ALTER TABLE "Order" ADD COLUMN "payNetwork" TEXT;
ALTER TABLE "Order" ADD COLUMN "payAddress" TEXT;
ALTER TABLE "PaymentSlip" ADD COLUMN "txHash" TEXT;
