-- CreateTable
CREATE TABLE "PayoutAccount" (
    "partnerId" TEXT NOT NULL,
    "accountHolderName" TEXT NOT NULL,
    "beneficiaryAddress" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "bankAddress" TEXT,
    "bankCountry" TEXT NOT NULL,
    "swiftBic" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "routingCode" TEXT,
    "currency" TEXT,
    "intermediaryBank" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutAccount_pkey" PRIMARY KEY ("partnerId")
);

-- AddForeignKey
ALTER TABLE "PayoutAccount" ADD CONSTRAINT "PayoutAccount_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same as 20261125120000_lock_public_tables for the new table: row level security on, no policies
-- (only the API server, the table owner, reads it; Supabase Data API roles see nothing). Bank details live here.
ALTER TABLE "PayoutAccount" ENABLE ROW LEVEL SECURITY;
