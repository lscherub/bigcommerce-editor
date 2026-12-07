-- CreateTable
CREATE TABLE "SizeSyncRun" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREVIEW',
    "totalPricingRecords" INTEGER NOT NULL DEFAULT 0,
    "exactMatches" INTEGER NOT NULL DEFAULT 0,
    "readyCount" INTEGER NOT NULL DEFAULT 0,
    "upToDateCount" INTEGER NOT NULL DEFAULT 0,
    "manualReviewCount" INTEGER NOT NULL DEFAULT 0,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "missingSizeCount" INTEGER NOT NULL DEFAULT 0,
    "ambiguousCount" INTEGER NOT NULL DEFAULT 0,
    "appliedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "productUpdateJobId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SizeSyncRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SizeSyncItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "bcProductId" INTEGER,
    "sku" TEXT NOT NULL DEFAULT '',
    "pricingProductName" TEXT NOT NULL DEFAULT '',
    "currentBcName" TEXT NOT NULL DEFAULT '',
    "sizeDesc" TEXT NOT NULL DEFAULT '',
    "proposedName" TEXT NOT NULL DEFAULT '',
    "matchStatus" TEXT NOT NULL,
    "reviewDecision" TEXT NOT NULL DEFAULT 'PENDING',
    "applyStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SizeSyncItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SizeSyncRun_createdAt_idx" ON "SizeSyncRun"("createdAt");

-- CreateIndex
CREATE INDEX "SizeSyncItem_runId_matchStatus_idx" ON "SizeSyncItem"("runId", "matchStatus");

-- CreateIndex
CREATE INDEX "SizeSyncItem_runId_sku_idx" ON "SizeSyncItem"("runId", "sku");

-- AddForeignKey
ALTER TABLE "SizeSyncItem" ADD CONSTRAINT "SizeSyncItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "SizeSyncRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
