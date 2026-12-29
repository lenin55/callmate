-- Admin password changes invalidate earlier admin tokens.
ALTER TABLE "Admin" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
