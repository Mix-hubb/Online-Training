-- More about the learner (filled in by them) and the partner's company (filled in by an admin or the partner).
CREATE TABLE "LearnerProfile" (
    "userId" TEXT NOT NULL,
    "phone" TEXT,
    "birthYear" INTEGER,
    "country" TEXT,
    "city" TEXT,
    "occupation" TEXT,
    "jobTitle" TEXT,
    "company" TEXT,
    "industry" TEXT,
    "experience" TEXT,
    "education" TEXT,
    "fieldOfStudy" TEXT,
    "licenseNo" TEXT,
    "goals" TEXT,
    "heardFrom" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LearnerProfile_pkey" PRIMARY KEY ("userId")
);
CREATE TABLE "PartnerCompany" (
    "partnerId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "tradingName" TEXT,
    "businessType" TEXT,
    "industry" TEXT,
    "companySize" TEXT,
    "registrationNo" TEXT,
    "taxId" TEXT,
    "taxBranch" TEXT,
    "country" TEXT,
    "registeredAddress" TEXT,
    "mailingAddress" TEXT,
    "contactName" TEXT,
    "contactPosition" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "billingName" TEXT,
    "billingEmail" TEXT,
    "billingPhone" TEXT,
    "signatoryName" TEXT,
    "signatoryPosition" TEXT,
    "contractNo" TEXT,
    "contractStart" TEXT,
    "contractEnd" TEXT,
    "internalNote" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PartnerCompany_pkey" PRIMARY KEY ("partnerId")
);
ALTER TABLE "LearnerProfile" ADD CONSTRAINT "LearnerProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PartnerCompany" ADD CONSTRAINT "PartnerCompany_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same protection as every other table: Supabase's public API cannot read them (see 20261125120000_lock_public_tables).
ALTER TABLE "LearnerProfile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerCompany" ENABLE ROW LEVEL SECURITY;
