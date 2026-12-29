-- AlterTable
ALTER TABLE "Settings" ADD COLUMN     "assistantName" TEXT;

-- Migrate legacy voice IDs to the modern Indian voice lineup
UPDATE "Settings" SET "voice" = 'diya' WHERE "voice" = 'kavya';
UPDATE "Settings" SET "voice" = 'rhea' WHERE "voice" = 'meera';
DELETE FROM "VoiceConfig" WHERE "id" IN ('kavya', 'meera');
