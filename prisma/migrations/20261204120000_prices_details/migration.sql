-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "areasServed" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "details" TEXT NOT NULL DEFAULT '{}',
ADD COLUMN     "fromPesewas" INTEGER,
ADD COLUMN     "fromUnit" TEXT,
ADD COLUMN     "hours" TEXT NOT NULL DEFAULT '{}',
ADD COLUMN     "payments" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "sinceYear" INTEGER;

-- CreateTable
CREATE TABLE "PriceItem" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "group" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "note" TEXT,
    "duration" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'fixed',
    "pricePesewas" INTEGER,
    "popular" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceItem_businessId_position_idx" ON "PriceItem"("businessId", "position");

-- AddForeignKey
ALTER TABLE "PriceItem" ADD CONSTRAINT "PriceItem_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

