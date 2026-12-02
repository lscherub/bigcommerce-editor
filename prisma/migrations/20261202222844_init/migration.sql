-- CreateEnum
CREATE TYPE "OperationStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'PARTIAL_FAILURE', 'FAILED');

-- CreateEnum
CREATE TYPE "JobItemStatus" AS ENUM ('PENDING', 'RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "ProductCache" (
    "id" TEXT NOT NULL,
    "bcProductId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "sku" TEXT NOT NULL DEFAULT '',
    "type" TEXT NOT NULL DEFAULT 'physical',
    "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "retailPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "salePrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "calculatedPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "inventoryLevel" INTEGER NOT NULL DEFAULT 0,
    "inventoryWarningLevel" INTEGER NOT NULL DEFAULT 0,
    "inventoryTracking" TEXT NOT NULL DEFAULT 'none',
    "brandId" INTEGER,
    "brandName" TEXT,
    "categoryIds" INTEGER[],
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "isFeatured" BOOLEAN NOT NULL DEFAULT false,
    "availability" TEXT NOT NULL DEFAULT 'available',
    "condition" TEXT NOT NULL DEFAULT 'New',
    "weight" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "height" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "depth" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL DEFAULT '',
    "pageTitle" TEXT NOT NULL DEFAULT '',
    "metaDescription" TEXT NOT NULL DEFAULT '',
    "metaKeywords" TEXT[],
    "searchKeywords" TEXT NOT NULL DEFAULT '',
    "customUrl" TEXT NOT NULL DEFAULT '',
    "gtin" TEXT NOT NULL DEFAULT '',
    "mpn" TEXT NOT NULL DEFAULT '',
    "upc" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "customFieldsJson" JSONB,
    "metafieldsJson" JSONB,
    "rawJson" JSONB,
    "bcDateModified" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VariantCache" (
    "id" TEXT NOT NULL,
    "bcVariantId" INTEGER NOT NULL,
    "bcProductId" INTEGER NOT NULL,
    "sku" TEXT NOT NULL DEFAULT '',
    "price" DOUBLE PRECISION,
    "costPrice" DOUBLE PRECISION,
    "retailPrice" DOUBLE PRECISION,
    "salePrice" DOUBLE PRECISION,
    "calculatedPrice" DOUBLE PRECISION,
    "inventoryLevel" INTEGER NOT NULL DEFAULT 0,
    "inventoryWarningLevel" INTEGER NOT NULL DEFAULT 0,
    "purchasingDisabled" BOOLEAN NOT NULL DEFAULT false,
    "optionValuesJson" JSONB,
    "imageUrl" TEXT,
    "gtin" TEXT NOT NULL DEFAULT '',
    "mpn" TEXT NOT NULL DEFAULT '',
    "upc" TEXT NOT NULL DEFAULT '',
    "weight" DOUBLE PRECISION,
    "rawJson" JSONB,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VariantCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageCache" (
    "id" TEXT NOT NULL,
    "bcImageId" INTEGER NOT NULL,
    "bcProductId" INTEGER NOT NULL,
    "isThumbnail" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL DEFAULT '',
    "imageFile" TEXT NOT NULL DEFAULT '',
    "urlZoom" TEXT NOT NULL DEFAULT '',
    "urlStandard" TEXT NOT NULL DEFAULT '',
    "urlThumbnail" TEXT NOT NULL DEFAULT '',
    "urlTiny" TEXT NOT NULL DEFAULT '',
    "imageHash" TEXT,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImageCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandCache" (
    "id" TEXT NOT NULL,
    "bcBrandId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "pageTitle" TEXT NOT NULL DEFAULT '',
    "metaDescription" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "customUrl" TEXT NOT NULL DEFAULT '',
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategoryCache" (
    "id" TEXT NOT NULL,
    "bcCategoryId" INTEGER NOT NULL,
    "parentId" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "treeDepth" INTEGER NOT NULL DEFAULT 0,
    "customUrl" TEXT NOT NULL DEFAULT '',
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CategoryCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppUser" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'admin',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'system',
    "density" TEXT NOT NULL DEFAULT 'compact',
    "defaultPageSize" INTEGER NOT NULL DEFAULT 100,
    "activeViewId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedView" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "columnsJson" JSONB NOT NULL,
    "filtersJson" JSONB,
    "sortJson" JSONB,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SavedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EditHistory" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "bcProductId" INTEGER NOT NULL,
    "bcVariantId" INTEGER,
    "sku" TEXT NOT NULL DEFAULT '',
    "productName" TEXT NOT NULL DEFAULT '',
    "entityType" TEXT NOT NULL DEFAULT 'product',
    "fieldName" TEXT NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUCCESS',
    "errorMessage" TEXT,
    "jobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductUpdateJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "status" "OperationStatus" NOT NULL DEFAULT 'PENDING',
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "processedItems" INTEGER NOT NULL DEFAULT 0,
    "succeededItems" INTEGER NOT NULL DEFAULT 0,
    "failedItems" INTEGER NOT NULL DEFAULT 0,
    "payloadJson" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductUpdateJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageUploadJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "jobType" TEXT NOT NULL DEFAULT 'BULK_IMPORT',
    "status" "OperationStatus" NOT NULL DEFAULT 'PENDING',
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "processedItems" INTEGER NOT NULL DEFAULT 0,
    "succeededItems" INTEGER NOT NULL DEFAULT 0,
    "failedItems" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImageUploadJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobItemResult" (
    "id" TEXT NOT NULL,
    "productUpdateJobId" TEXT,
    "imageUploadJobId" TEXT,
    "bcProductId" INTEGER NOT NULL,
    "bcVariantId" INTEGER,
    "sku" TEXT NOT NULL DEFAULT '',
    "targetName" TEXT NOT NULL DEFAULT '',
    "action" TEXT NOT NULL DEFAULT 'UPDATE',
    "status" "JobItemStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "requestJson" JSONB,
    "responseJson" JSONB,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "JobItemResult_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncLog" (
    "id" TEXT NOT NULL,
    "syncType" TEXT NOT NULL DEFAULT 'FULL',
    "status" "OperationStatus" NOT NULL DEFAULT 'RUNNING',
    "productsSynced" INTEGER NOT NULL DEFAULT 0,
    "variantsSynced" INTEGER NOT NULL DEFAULT 0,
    "imagesSynced" INTEGER NOT NULL DEFAULT 0,
    "brandsSynced" INTEGER NOT NULL DEFAULT 0,
    "categoriesSynced" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "SyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "valueJson" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductCache_bcProductId_key" ON "ProductCache"("bcProductId");

-- CreateIndex
CREATE INDEX "ProductCache_sku_idx" ON "ProductCache"("sku");

-- CreateIndex
CREATE INDEX "ProductCache_name_idx" ON "ProductCache"("name");

-- CreateIndex
CREATE INDEX "ProductCache_brandId_idx" ON "ProductCache"("brandId");

-- CreateIndex
CREATE INDEX "ProductCache_isVisible_idx" ON "ProductCache"("isVisible");

-- CreateIndex
CREATE UNIQUE INDEX "VariantCache_bcVariantId_key" ON "VariantCache"("bcVariantId");

-- CreateIndex
CREATE INDEX "VariantCache_bcProductId_idx" ON "VariantCache"("bcProductId");

-- CreateIndex
CREATE INDEX "VariantCache_sku_idx" ON "VariantCache"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "ImageCache_bcImageId_key" ON "ImageCache"("bcImageId");

-- CreateIndex
CREATE INDEX "ImageCache_bcProductId_idx" ON "ImageCache"("bcProductId");

-- CreateIndex
CREATE INDEX "ImageCache_imageHash_idx" ON "ImageCache"("imageHash");

-- CreateIndex
CREATE UNIQUE INDEX "BrandCache_bcBrandId_key" ON "BrandCache"("bcBrandId");

-- CreateIndex
CREATE INDEX "BrandCache_name_idx" ON "BrandCache"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CategoryCache_bcCategoryId_key" ON "CategoryCache"("bcCategoryId");

-- CreateIndex
CREATE INDEX "CategoryCache_parentId_idx" ON "CategoryCache"("parentId");

-- CreateIndex
CREATE INDEX "CategoryCache_name_idx" ON "CategoryCache"("name");

-- CreateIndex
CREATE UNIQUE INDEX "AppUser_email_key" ON "AppUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "UserPreference_userId_key" ON "UserPreference"("userId");

-- CreateIndex
CREATE INDEX "EditHistory_bcProductId_idx" ON "EditHistory"("bcProductId");

-- CreateIndex
CREATE INDEX "EditHistory_createdAt_idx" ON "EditHistory"("createdAt");

-- CreateIndex
CREATE INDEX "EditHistory_jobId_idx" ON "EditHistory"("jobId");

-- CreateIndex
CREATE INDEX "ProductUpdateJob_status_idx" ON "ProductUpdateJob"("status");

-- CreateIndex
CREATE INDEX "ProductUpdateJob_createdAt_idx" ON "ProductUpdateJob"("createdAt");

-- CreateIndex
CREATE INDEX "ImageUploadJob_status_idx" ON "ImageUploadJob"("status");

-- CreateIndex
CREATE INDEX "ImageUploadJob_createdAt_idx" ON "ImageUploadJob"("createdAt");

-- CreateIndex
CREATE INDEX "JobItemResult_productUpdateJobId_status_idx" ON "JobItemResult"("productUpdateJobId", "status");

-- CreateIndex
CREATE INDEX "JobItemResult_imageUploadJobId_status_idx" ON "JobItemResult"("imageUploadJobId", "status");

-- CreateIndex
CREATE INDEX "JobItemResult_bcProductId_idx" ON "JobItemResult"("bcProductId");

-- CreateIndex
CREATE INDEX "SyncLog_startedAt_idx" ON "SyncLog"("startedAt");

-- AddForeignKey
ALTER TABLE "VariantCache" ADD CONSTRAINT "VariantCache_bcProductId_fkey" FOREIGN KEY ("bcProductId") REFERENCES "ProductCache"("bcProductId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageCache" ADD CONSTRAINT "ImageCache_bcProductId_fkey" FOREIGN KEY ("bcProductId") REFERENCES "ProductCache"("bcProductId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserPreference" ADD CONSTRAINT "UserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedView" ADD CONSTRAINT "SavedView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "AppUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobItemResult" ADD CONSTRAINT "JobItemResult_productUpdateJobId_fkey" FOREIGN KEY ("productUpdateJobId") REFERENCES "ProductUpdateJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "JobItemResult" ADD CONSTRAINT "JobItemResult_imageUploadJobId_fkey" FOREIGN KEY ("imageUploadJobId") REFERENCES "ImageUploadJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
