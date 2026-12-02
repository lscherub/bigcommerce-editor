import "server-only";
import { prisma } from "@/lib/db";
import {
  listBrandsPage,
  listCategoriesPage,
  listProductsPage,
} from "@/lib/bigcommerce/catalog";
import type { BigCommerceProduct } from "@/lib/bigcommerce/types";

export async function syncBrandsAndCategories(): Promise<{
  brandsSynced: number;
  categoriesSynced: number;
  brandMap: Map<number, string>;
}> {
  const brandMap = new Map<number, string>();
  let brandsSynced = 0;
  let brandPage = 1;
  let totalBrandPages = 1;

  do {
    const res = await listBrandsPage(brandPage, 250);
    totalBrandPages = res.meta.pagination.total_pages || 1;
    for (const b of res.data) {
      brandMap.set(b.id, b.name);
      await prisma.brandCache.upsert({
        where: { bcBrandId: b.id },
        create: {
          bcBrandId: b.id,
          name: b.name,
          pageTitle: b.page_title ?? "",
          metaDescription: b.meta_description ?? "",
          imageUrl: b.image_url ?? "",
          customUrl: b.custom_url?.url ?? "",
          lastSyncedAt: new Date(),
        },
        update: {
          name: b.name,
          pageTitle: b.page_title ?? "",
          metaDescription: b.meta_description ?? "",
          imageUrl: b.image_url ?? "",
          customUrl: b.custom_url?.url ?? "",
          lastSyncedAt: new Date(),
        },
      });
      brandsSynced++;
    }
    brandPage++;
  } while (brandPage <= totalBrandPages);

  let categoriesSynced = 0;
  let catPage = 1;
  let totalCatPages = 1;

  do {
    const res = await listCategoriesPage(catPage, 250);
    totalCatPages = res.meta.pagination.total_pages || 1;
    for (const c of res.data) {
      await prisma.categoryCache.upsert({
        where: { bcCategoryId: c.id },
        create: {
          bcCategoryId: c.id,
          parentId: c.parent_id ?? 0,
          name: c.name,
          isVisible: c.is_visible ?? true,
          sortOrder: c.sort_order ?? 0,
          customUrl: c.custom_url?.url ?? "",
          lastSyncedAt: new Date(),
        },
        update: {
          parentId: c.parent_id ?? 0,
          name: c.name,
          isVisible: c.is_visible ?? true,
          sortOrder: c.sort_order ?? 0,
          customUrl: c.custom_url?.url ?? "",
          lastSyncedAt: new Date(),
        },
      });
      categoriesSynced++;
    }
    catPage++;
  } while (catPage <= totalCatPages);

  return { brandsSynced, categoriesSynced, brandMap };
}

export async function upsertProductToCache(
  p: BigCommerceProduct,
  brandMap?: Map<number, string>
): Promise<{ variantsCount: number; imagesCount: number }> {
  let resolvedBrandName: string | null = null;
  if (p.brand_id) {
    if (brandMap?.has(p.brand_id)) {
      resolvedBrandName = brandMap.get(p.brand_id) ?? null;
    } else {
      const cachedBrand = await prisma.brandCache.findUnique({
        where: { bcBrandId: p.brand_id },
        select: { name: true },
      });
      resolvedBrandName = cachedBrand?.name ?? null;
    }
  }

  const bcDateModified = p.date_modified ? new Date(p.date_modified) : null;

  await prisma.productCache.upsert({
    where: { bcProductId: p.id },
    create: {
      bcProductId: p.id,
      name: p.name ?? "",
      sku: p.sku ?? "",
      type: p.type ?? "physical",
      price: p.price ?? 0,
      costPrice: p.cost_price ?? 0,
      retailPrice: p.retail_price ?? 0,
      salePrice: p.sale_price ?? 0,
      calculatedPrice: p.calculated_price ?? p.price ?? 0,
      inventoryLevel: p.inventory_level ?? 0,
      inventoryWarningLevel: p.inventory_warning_level ?? 0,
      inventoryTracking: p.inventory_tracking ?? "none",
      brandId: p.brand_id || null,
      brandName: resolvedBrandName,
      categoryIds: p.categories ?? [],
      isVisible: p.is_visible ?? true,
      isFeatured: p.is_featured ?? false,
      availability: p.availability ?? "available",
      condition: p.condition ?? "New",
      weight: p.weight ?? 0,
      width: p.width ?? 0,
      height: p.height ?? 0,
      depth: p.depth ?? 0,
      description: p.description ?? "",
      pageTitle: p.page_title ?? "",
      metaDescription: p.meta_description ?? "",
      metaKeywords: p.meta_keywords ?? [],
      searchKeywords: p.search_keywords ?? "",
      customUrl: p.custom_url?.url ?? "",
      gtin: p.gtin ?? "",
      mpn: p.mpn ?? "",
      upc: p.upc ?? "",
      sortOrder: p.sort_order ?? 0,
      customFieldsJson: (p.custom_fields ?? []) as unknown as object,
      rawJson: p as unknown as object,
      bcDateModified,
      lastSyncedAt: new Date(),
    },
    update: {
      name: p.name ?? "",
      sku: p.sku ?? "",
      type: p.type ?? "physical",
      price: p.price ?? 0,
      costPrice: p.cost_price ?? 0,
      retailPrice: p.retail_price ?? 0,
      salePrice: p.sale_price ?? 0,
      calculatedPrice: p.calculated_price ?? p.price ?? 0,
      inventoryLevel: p.inventory_level ?? 0,
      inventoryWarningLevel: p.inventory_warning_level ?? 0,
      inventoryTracking: p.inventory_tracking ?? "none",
      brandId: p.brand_id || null,
      brandName: resolvedBrandName,
      categoryIds: p.categories ?? [],
      isVisible: p.is_visible ?? true,
      isFeatured: p.is_featured ?? false,
      availability: p.availability ?? "available",
      condition: p.condition ?? "New",
      weight: p.weight ?? 0,
      width: p.width ?? 0,
      height: p.height ?? 0,
      depth: p.depth ?? 0,
      description: p.description ?? "",
      pageTitle: p.page_title ?? "",
      metaDescription: p.meta_description ?? "",
      metaKeywords: p.meta_keywords ?? [],
      searchKeywords: p.search_keywords ?? "",
      customUrl: p.custom_url?.url ?? "",
      gtin: p.gtin ?? "",
      mpn: p.mpn ?? "",
      upc: p.upc ?? "",
      sortOrder: p.sort_order ?? 0,
      customFieldsJson: (p.custom_fields ?? []) as unknown as object,
      rawJson: p as unknown as object,
      bcDateModified,
      lastSyncedAt: new Date(),
    },
  });

  // Sync variants for this product
  const variants = p.variants ?? [];
  const variantIds = variants.map((v) => v.id);
  if (variantIds.length > 0) {
    await prisma.variantCache.deleteMany({
      where: { bcProductId: p.id, bcVariantId: { notIn: variantIds } },
    });
  } else {
    await prisma.variantCache.deleteMany({ where: { bcProductId: p.id } });
  }

  for (const v of variants) {
    await prisma.variantCache.upsert({
      where: { bcVariantId: v.id },
      create: {
        bcVariantId: v.id,
        bcProductId: p.id,
        sku: v.sku ?? "",
        price: v.price,
        costPrice: v.cost_price,
        retailPrice: v.retail_price,
        salePrice: v.sale_price,
        calculatedPrice: v.calculated_price,
        inventoryLevel: v.inventory_level ?? 0,
        inventoryWarningLevel: v.inventory_warning_level ?? 0,
        purchasingDisabled: v.purchasing_disabled ?? false,
        optionValuesJson: (v.option_values ?? []) as unknown as object,
        imageUrl: v.image_url || null,
        gtin: v.gtin ?? "",
        mpn: v.mpn ?? "",
        upc: v.upc ?? "",
        weight: v.weight,
        rawJson: v as unknown as object,
        lastSyncedAt: new Date(),
      },
      update: {
        bcProductId: p.id,
        sku: v.sku ?? "",
        price: v.price,
        costPrice: v.cost_price,
        retailPrice: v.retail_price,
        salePrice: v.sale_price,
        calculatedPrice: v.calculated_price,
        inventoryLevel: v.inventory_level ?? 0,
        inventoryWarningLevel: v.inventory_warning_level ?? 0,
        purchasingDisabled: v.purchasing_disabled ?? false,
        optionValuesJson: (v.option_values ?? []) as unknown as object,
        imageUrl: v.image_url || null,
        gtin: v.gtin ?? "",
        mpn: v.mpn ?? "",
        upc: v.upc ?? "",
        weight: v.weight,
        rawJson: v as unknown as object,
        lastSyncedAt: new Date(),
      },
    });
  }

  // Sync images for this product
  const images = p.images ?? [];
  const imageIds = images.map((img) => img.id);
  if (imageIds.length > 0) {
    await prisma.imageCache.deleteMany({
      where: { bcProductId: p.id, bcImageId: { notIn: imageIds } },
    });
  } else {
    await prisma.imageCache.deleteMany({ where: { bcProductId: p.id } });
  }

  for (const img of images) {
    await prisma.imageCache.upsert({
      where: { bcImageId: img.id },
      create: {
        bcImageId: img.id,
        bcProductId: p.id,
        isThumbnail: img.is_thumbnail ?? false,
        sortOrder: img.sort_order ?? 0,
        description: img.description ?? "",
        imageFile: img.image_file ?? "",
        urlZoom: img.url_zoom ?? "",
        urlStandard: img.url_standard ?? "",
        urlThumbnail: img.url_thumbnail ?? "",
        urlTiny: img.url_tiny ?? "",
        lastSyncedAt: new Date(),
      },
      update: {
        bcProductId: p.id,
        isThumbnail: img.is_thumbnail ?? false,
        sortOrder: img.sort_order ?? 0,
        description: img.description ?? "",
        imageFile: img.image_file ?? "",
        urlZoom: img.url_zoom ?? "",
        urlStandard: img.url_standard ?? "",
        urlThumbnail: img.url_thumbnail ?? "",
        urlTiny: img.url_tiny ?? "",
        lastSyncedAt: new Date(),
      },
    });
  }

  return { variantsCount: variants.length, imagesCount: images.length };
}

export interface SyncStepResult {
  syncLogId: string;
  page: number;
  totalPages: number;
  totalProducts: number;
  productsSyncedInStep: number;
  variantsSyncedInStep: number;
  imagesSyncedInStep: number;
  brandsSynced: number;
  categoriesSynced: number;
  hasMore: boolean;
  nextPage: number | null;
}

export async function runCatalogSyncStep(params: {
  page?: number;
  limit?: number;
  syncLogId?: string;
}): Promise<SyncStepResult> {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 50, 100);

  let syncLogId: string;
  let brandsSynced = 0;
  let categoriesSynced = 0;
  let brandMap: Map<number, string> | undefined;

  if (!params.syncLogId || page === 1) {
    const log = await prisma.syncLog.create({
      data: {
        syncType: "FULL",
        status: "RUNNING",
      },
    });
    syncLogId = log.id;

    const bcMeta = await syncBrandsAndCategories();
    brandsSynced = bcMeta.brandsSynced;
    categoriesSynced = bcMeta.categoriesSynced;
    brandMap = bcMeta.brandMap;
  } else {
    syncLogId = params.syncLogId;
  }

  try {
    const res = await listProductsPage({
      page,
      limit,
      include: "variants,images,custom_fields",
    });

    let variantsSyncedInStep = 0;
    let imagesSyncedInStep = 0;

    for (const product of res.data) {
      const counts = await upsertProductToCache(product, brandMap);
      variantsSyncedInStep += counts.variantsCount;
      imagesSyncedInStep += counts.imagesCount;
    }

    const totalPages = res.meta.pagination.total_pages || 1;
    const totalProducts = res.meta.pagination.total || res.data.length;
    const hasMore = page < totalPages;

    await prisma.syncLog.update({
      where: { id: syncLogId },
      data: {
        status: hasMore ? "RUNNING" : "COMPLETED",
        productsSynced: { increment: res.data.length },
        variantsSynced: { increment: variantsSyncedInStep },
        imagesSynced: { increment: imagesSyncedInStep },
        brandsSynced: brandsSynced > 0 ? brandsSynced : undefined,
        categoriesSynced: categoriesSynced > 0 ? categoriesSynced : undefined,
        completedAt: hasMore ? undefined : new Date(),
      },
    });

    return {
      syncLogId,
      page,
      totalPages,
      totalProducts,
      productsSyncedInStep: res.data.length,
      variantsSyncedInStep,
      imagesSyncedInStep,
      brandsSynced,
      categoriesSynced,
      hasMore,
      nextPage: hasMore ? page + 1 : null,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown sync error";
    await prisma.syncLog.update({
      where: { id: syncLogId },
      data: {
        status: "FAILED",
        errorMessage: message,
        completedAt: new Date(),
      },
    });
    throw err;
  }
}
