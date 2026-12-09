import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { listCategoriesPage } from "@/lib/bigcommerce/catalog";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

async function syncCategoriesFromBigCommerce() {
  const allCategories = [];
  let page = 1;
  while (true) {
    const res = await listCategoriesPage(page, 250);
    allCategories.push(...res.data);
    const totalPages = res.meta?.pagination?.total_pages ?? 1;
    if (page >= totalPages || res.data.length === 0) break;
    page++;
  }

  const ids = allCategories.map((c) => c.id);
  if (ids.length > 0) {
    await prisma.categoryCache.deleteMany({
      where: { bcCategoryId: { notIn: ids } },
    });
  }

  for (const cat of allCategories) {
    await prisma.categoryCache.upsert({
      where: { bcCategoryId: cat.id },
      create: {
        bcCategoryId: cat.id,
        parentId: cat.parent_id ?? 0,
        name: cat.name,
        isVisible: cat.is_visible ?? true,
        sortOrder: cat.sort_order ?? 0,
        treeDepth: 0,
        customUrl: cat.custom_url?.url ?? "",
        lastSyncedAt: new Date(),
      },
      update: {
        parentId: cat.parent_id ?? 0,
        name: cat.name,
        isVisible: cat.is_visible ?? true,
        sortOrder: cat.sort_order ?? 0,
        customUrl: cat.custom_url?.url ?? "",
        lastSyncedAt: new Date(),
      },
    });
  }

  return prisma.categoryCache.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const refresh = searchParams.get("refresh") === "true";

    let categories = await prisma.categoryCache.findMany({
      orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    });

    const isStale =
      categories.length === 0 ||
      Date.now() - new Date(categories[0].lastSyncedAt).getTime() > CACHE_TTL_MS;

    if (refresh || isStale) {
      try {
        categories = await syncCategoriesFromBigCommerce();
      } catch (err) {
        // If refresh was explicitly requested, surface the error; otherwise return cached
        if (refresh || categories.length === 0) {
          throw err;
        }
      }
    }

    return NextResponse.json({ categories });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load BigCommerce categories";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
