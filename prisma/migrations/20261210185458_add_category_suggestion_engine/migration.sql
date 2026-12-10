-- CreateTable
CREATE TABLE "CategorySuggestionRule" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keywords" TEXT[],
    "negativeKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "searchFields" TEXT[] DEFAULT ARRAY['name', 'description']::TEXT[],
    "categoryIds" INTEGER[],
    "matchMode" TEXT NOT NULL DEFAULT 'ANY',
    "priority" INTEGER NOT NULL DEFAULT 10,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategorySuggestionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategorySuggestionFeedback" (
    "id" TEXT NOT NULL,
    "bcProductId" INTEGER NOT NULL,
    "productName" TEXT NOT NULL DEFAULT '',
    "brandName" TEXT NOT NULL DEFAULT '',
    "categoryId" INTEGER NOT NULL,
    "ruleId" TEXT,
    "action" TEXT NOT NULL,
    "matchedKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CategorySuggestionFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CategorySuggestionRule_enabled_idx" ON "CategorySuggestionRule"("enabled");

-- CreateIndex
CREATE INDEX "CategorySuggestionRule_priority_idx" ON "CategorySuggestionRule"("priority");

-- CreateIndex
CREATE INDEX "CategorySuggestionFeedback_bcProductId_idx" ON "CategorySuggestionFeedback"("bcProductId");

-- CreateIndex
CREATE INDEX "CategorySuggestionFeedback_categoryId_idx" ON "CategorySuggestionFeedback"("categoryId");

-- CreateIndex
CREATE INDEX "CategorySuggestionFeedback_ruleId_idx" ON "CategorySuggestionFeedback"("ruleId");

-- CreateIndex
CREATE INDEX "CategorySuggestionFeedback_action_idx" ON "CategorySuggestionFeedback"("action");

-- CreateIndex
CREATE INDEX "CategorySuggestionFeedback_createdAt_idx" ON "CategorySuggestionFeedback"("createdAt");
