-- AlterTable
ALTER TABLE "ConciergeDeal" ADD COLUMN     "recordedByBusiness" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "businessState" TEXT NOT NULL DEFAULT 'new';

-- CreateTable
CREATE TABLE "ListingSubscription" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "planCode" TEXT,
    "subscriptionCode" TEXT,
    "emailToken" TEXT,
    "customerCode" TEXT,
    "currentPeriodEnd" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "lastEvent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListingSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListingSubscription_businessId_key" ON "ListingSubscription"("businessId");

-- CreateIndex
CREATE UNIQUE INDEX "ListingSubscription_subscriptionCode_key" ON "ListingSubscription"("subscriptionCode");

-- CreateIndex
CREATE INDEX "ListingSubscription_status_idx" ON "ListingSubscription"("status");

-- AddForeignKey
ALTER TABLE "ListingSubscription" ADD CONSTRAINT "ListingSubscription_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;
