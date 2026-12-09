-- Non-destructive addition of Brand, Interpreted Size, and Exclusion flag to SizeSyncItem
ALTER TABLE "SizeSyncItem" ADD COLUMN IF NOT EXISTS "brandName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SizeSyncItem" ADD COLUMN IF NOT EXISTS "interpretedSize" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SizeSyncItem" ADD COLUMN IF NOT EXISTS "isExcluded" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "SizeSyncItem_runId_isExcluded_idx" ON "SizeSyncItem"("runId", "isExcluded");
CREATE INDEX IF NOT EXISTS "SizeSyncItem_runId_brandName_idx" ON "SizeSyncItem"("runId", "brandName");
