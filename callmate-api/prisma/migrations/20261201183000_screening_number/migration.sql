-- Which Callmate number answers for which user. Replaces the BOLNA_INBOUND env map, so a number
-- can be given to a user without an API restart.
ALTER TABLE "User" ADD COLUMN "screeningNumber" TEXT;
ALTER TABLE "User" ADD COLUMN "screeningAgentId" TEXT;
CREATE UNIQUE INDEX "User_screeningNumber_key" ON "User"("screeningNumber");
CREATE INDEX "User_screeningAgentId_idx" ON "User"("screeningAgentId");
