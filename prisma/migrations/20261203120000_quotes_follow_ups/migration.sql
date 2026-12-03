-- AlterTable
ALTER TABLE "ConciergeDeal" ADD COLUMN     "businessNote" TEXT,
ADD COLUMN     "businessRespondedAt" TIMESTAMP(3),
ADD COLUMN     "businessStatus" TEXT NOT NULL DEFAULT 'confirmed',
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'team';

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "followUp1At" TIMESTAMP(3),
ADD COLUMN     "followUp2At" TIMESTAMP(3),
ADD COLUMN     "followUpAnswer" TEXT,
ADD COLUMN     "followUpAnsweredAt" TIMESTAMP(3),
ADD COLUMN     "followUpToken" TEXT;

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "enquiryId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "details" TEXT,
    "pricePesewas" INTEGER NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sent',
    "declineReason" TEXT,
    "respondedAt" TIMESTAMP(3),
    "dealId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Quote_ref_key" ON "Quote"("ref");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_token_key" ON "Quote"("token");

-- CreateIndex
CREATE UNIQUE INDEX "Quote_dealId_key" ON "Quote"("dealId");

-- CreateIndex
CREATE INDEX "Quote_businessId_createdAt_idx" ON "Quote"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Quote_status_validUntil_idx" ON "Quote"("status", "validUntil");

-- CreateIndex
CREATE UNIQUE INDEX "Enquiry_followUpToken_key" ON "Enquiry"("followUpToken");

-- CreateIndex
CREATE INDEX "Enquiry_followUp1At_createdAt_idx" ON "Enquiry"("followUp1At", "createdAt");

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "ConciergeDeal"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Deals businesses recorded from their dashboard (#156) before "source" existed.
UPDATE "ConciergeDeal" SET "source" = 'business' WHERE "recordedByBusiness" = true;
