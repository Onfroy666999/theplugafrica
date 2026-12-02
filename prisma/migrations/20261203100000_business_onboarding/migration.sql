-- Issue #154: business owners, the signed agreement, and the waitlist's onboarding link. No documents are stored.
ALTER TABLE "Business" ADD COLUMN "ownerId" TEXT;
ALTER TABLE "Business" ADD COLUMN "documentsSentAt" TIMESTAMP(3);
ALTER TABLE "Business" ADD COLUMN "agreementVersion" TEXT;
ALTER TABLE "Business" ADD COLUMN "agreementHash" TEXT;
ALTER TABLE "Business" ADD COLUMN "agreementSignedAt" TIMESTAMP(3);
ALTER TABLE "Business" ADD COLUMN "agreementSignedName" TEXT;
ALTER TABLE "Business" ADD COLUMN "agreementSignedIp" TEXT;
ALTER TABLE "Business" ADD COLUMN "agreementUserAgent" TEXT;
ALTER TABLE "Business" ADD COLUMN "submittedAt" TIMESTAMP(3);
ALTER TABLE "Business" ADD COLUMN "verifiedEmailedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Business_ownerId_key" ON "Business"("ownerId");
ALTER TABLE "Business" ADD CONSTRAINT "Business_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "WaitlistEntry" ADD COLUMN "onboardToken" TEXT;
ALTER TABLE "WaitlistEntry" ADD COLUMN "businessId" TEXT;
CREATE UNIQUE INDEX "WaitlistEntry_onboardToken_key" ON "WaitlistEntry"("onboardToken");
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE SET NULL ON UPDATE CASCADE;
