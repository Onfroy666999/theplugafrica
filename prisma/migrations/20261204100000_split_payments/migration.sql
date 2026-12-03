-- AlterTable
ALTER TABLE "Business" ADD COLUMN     "payoutLabel" TEXT,
ADD COLUMN     "payoutSetAt" TIMESTAMP(3),
ADD COLUMN     "payoutSubaccount" TEXT,
ADD COLUMN     "payoutTermsAt" TIMESTAMP(3),
ADD COLUMN     "payoutTermsVersion" TEXT,
ADD COLUMN     "splitEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ConciergeDeal" ADD COLUMN     "paidPesewas" INTEGER,
ADD COLUMN     "paidViaPlugAt" TIMESTAMP(3),
ADD COLUMN     "paystackRef" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Business_payoutSubaccount_key" ON "Business"("payoutSubaccount");

-- CreateIndex
CREATE UNIQUE INDEX "ConciergeDeal_paystackRef_key" ON "ConciergeDeal"("paystackRef");

