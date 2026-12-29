-- CreateEnum
CREATE TYPE "AvailabilityMode" AS ENUM ('AVAILABLE', 'IN_MEETING', 'DRIVING', 'DEEP_WORK', 'WITH_CLIENT', 'AFTER_HOURS');

-- CreateEnum
CREATE TYPE "ContactCategory" AS ENUM ('CLIENT', 'LEAD', 'VENDOR', 'VIP', 'TEAM', 'PERSONAL');

-- CreateEnum
CREATE TYPE "ContactTone" AS ENUM ('CASUAL', 'WARM', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "CallbackMode" AS ENUM ('REMIND', 'AUTO_PRECONFIRMED');

-- CreateEnum
CREATE TYPE "CallbackStatus" AS ENUM ('SUGGESTED', 'SCHEDULED', 'DIALLING', 'COMPLETED', 'CANCELLED', 'MISSED');

-- CreateEnum
CREATE TYPE "MemorySource" AS ENUM ('USER', 'AI_SUGGESTED');

-- CreateEnum
CREATE TYPE "MemoryStatus" AS ENUM ('SAVED', 'SUGGESTED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "FeedItemType" AS ENUM ('SERVICE', 'FAQ', 'POLICY', 'OFFER', 'HOURS', 'LOCATION');

-- CreateEnum
CREATE TYPE "BusinessModerationStatus" AS ENUM ('APPROVED', 'FLAGGED', 'DISABLED');

-- AlterTable
ALTER TABLE "SavedContact" ADD COLUMN     "category" "ContactCategory" NOT NULL DEFAULT 'PERSONAL',
ADD COLUMN     "tone" "ContactTone" NOT NULL DEFAULT 'WARM',
ADD COLUMN     "vipBypass" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "availabilityMode" "AvailabilityMode" NOT NULL DEFAULT 'AVAILABLE',
ADD COLUMN     "availabilityNote" TEXT,
ADD COLUMN     "availabilityUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Callback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "contactId" TEXT,
    "sourceCallId" TEXT,
    "targetName" TEXT NOT NULL,
    "targetPhone" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "mode" "CallbackMode" NOT NULL DEFAULT 'REMIND',
    "status" "CallbackStatus" NOT NULL DEFAULT 'SUGGESTED',
    "language" TEXT NOT NULL DEFAULT 'en',
    "plan" JSONB NOT NULL,
    "opening" JSONB NOT NULL,
    "planHash" TEXT,
    "holdMs" INTEGER,
    "confirmedAt" TIMESTAMP(3),
    "retryPolicy" JSONB NOT NULL,
    "resultCallId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Callback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContactMemory" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fact" TEXT NOT NULL,
    "source" "MemorySource" NOT NULL DEFAULT 'USER',
    "status" "MemoryStatus" NOT NULL DEFAULT 'SAVED',
    "sourceCallId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContactMemory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessProfile" (
    "userId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "locationNote" TEXT,
    "workingHours" TEXT,
    "vibe" TEXT,
    "targetCustomers" TEXT,
    "greetingContext" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "moderationStatus" "BusinessModerationStatus" NOT NULL DEFAULT 'APPROVED',
    "moderationNote" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "moderatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "FeedItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "FeedItemType" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "priceHint" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Playbook" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "goalTemplate" TEXT NOT NULL,
    "defaultPlan" JSONB NOT NULL,
    "suggestedCategory" "ContactCategory",
    "defaultLanguage" TEXT NOT NULL DEFAULT 'auto',
    "badge" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Playbook_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Callback_userId_status_scheduledFor_idx" ON "Callback"("userId", "status", "scheduledFor");

-- CreateIndex
CREATE INDEX "Callback_userId_contactId_idx" ON "Callback"("userId", "contactId");

-- CreateIndex
CREATE INDEX "Callback_sourceCallId_idx" ON "Callback"("sourceCallId");

-- CreateIndex
CREATE INDEX "ContactMemory_contactId_status_idx" ON "ContactMemory"("contactId", "status");

-- CreateIndex
CREATE INDEX "ContactMemory_userId_status_idx" ON "ContactMemory"("userId", "status");

-- CreateIndex
CREATE INDEX "FeedItem_userId_active_sortOrder_idx" ON "FeedItem"("userId", "active", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Playbook_slug_key" ON "Playbook"("slug");

-- CreateIndex
CREATE INDEX "Playbook_active_sortOrder_idx" ON "Playbook"("active", "sortOrder");

-- AddForeignKey
ALTER TABLE "Callback" ADD CONSTRAINT "Callback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Callback" ADD CONSTRAINT "Callback_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "SavedContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Callback" ADD CONSTRAINT "Callback_sourceCallId_fkey" FOREIGN KEY ("sourceCallId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactMemory" ADD CONSTRAINT "ContactMemory_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "SavedContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContactMemory" ADD CONSTRAINT "ContactMemory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessProfile" ADD CONSTRAINT "BusinessProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedItem" ADD CONSTRAINT "FeedItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "BusinessProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
