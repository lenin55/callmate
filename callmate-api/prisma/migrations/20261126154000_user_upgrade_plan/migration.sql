-- Add user upgrade plan, billing cycle, and top-up booster minutes.
ALTER TABLE "User" ADD COLUMN "planId" TEXT NOT NULL DEFAULT 'starter';
ALTER TABLE "User" ADD COLUMN "billingCycle" TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE "User" ADD COLUMN "topUpMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN "planUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
