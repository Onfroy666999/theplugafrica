-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "alertEmail" TEXT,
ADD COLUMN     "requestEmail" TEXT;

-- CreateTable
CREATE TABLE "ListingViewDay" (
    "businessId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ListingViewDay_pkey" PRIMARY KEY ("businessId","day")
);

-- CreateIndex
CREATE INDEX "ListingViewDay_day_idx" ON "ListingViewDay"("day");

-- AddForeignKey
ALTER TABLE "ListingViewDay" ADD CONSTRAINT "ListingViewDay_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

