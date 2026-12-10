-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "promptHiddenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];
