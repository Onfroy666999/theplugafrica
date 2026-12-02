-- Issue #144: direct deals, the customer's thank-you email and link, and issue reports.
ALTER TABLE "ConciergeDeal" ALTER COLUMN "requestId" DROP NOT NULL;
ALTER TABLE "ConciergeDeal" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'concierge';
ALTER TABLE "ConciergeDeal" ADD COLUMN "enquiryId" TEXT;
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerName" TEXT;
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerEmail" TEXT;
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerPhone" TEXT;
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerToken" TEXT;
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerStatus" TEXT NOT NULL DEFAULT 'awaiting';
ALTER TABLE "ConciergeDeal" ADD COLUMN "customerRespondedAt" TIMESTAMP(3);
ALTER TABLE "ConciergeDeal" ADD COLUMN "thanksSentAt" TIMESTAMP(3);
ALTER TABLE "ConciergeDeal" ADD COLUMN "reminderSentAt" TIMESTAMP(3);

-- Deals recorded before this change: the customer from their concierge request, and a link token.
UPDATE "ConciergeDeal" d SET "customerName" = r."name", "customerEmail" = r."email", "customerPhone" = r."phone"
FROM "ConciergeRequest" r WHERE d."requestId" = r."id";
UPDATE "ConciergeDeal" SET "customerToken" = md5(random()::text || "id" || clock_timestamp()::text) WHERE "customerToken" IS NULL;

CREATE UNIQUE INDEX "ConciergeDeal_customerToken_key" ON "ConciergeDeal"("customerToken");
CREATE INDEX "ConciergeDeal_enquiryId_idx" ON "ConciergeDeal"("enquiryId");
ALTER TABLE "ConciergeDeal" ADD CONSTRAINT "ConciergeDeal_enquiryId_fkey" FOREIGN KEY ("enquiryId") REFERENCES "Enquiry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "DealIssue" (
    "id" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DealIssue_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DealIssue_ref_key" ON "DealIssue"("ref");
CREATE INDEX "DealIssue_status_createdAt_idx" ON "DealIssue"("status", "createdAt");
ALTER TABLE "DealIssue" ADD CONSTRAINT "DealIssue_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "ConciergeDeal"("id") ON DELETE CASCADE ON UPDATE CASCADE;
