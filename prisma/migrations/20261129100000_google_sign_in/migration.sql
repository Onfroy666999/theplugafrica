-- Issue #136: Google sign-in.
ALTER TABLE "User" ADD COLUMN "lastSignInWith" TEXT;
ALTER TABLE "User" ADD COLUMN "googleSub" TEXT;
CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");
