import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [
      productsCount,
      variantsCount,
      imagesCount,
      brandsCount,
      categoriesCount,
      recentLogs,
    ] = await Promise.all([
      prisma.productCache.count(),
      prisma.variantCache.count(),
      prisma.imageCache.count(),
      prisma.brandCache.count(),
      prisma.categoryCache.count(),
      prisma.syncLog.findMany({
        orderBy: { startedAt: "desc" },
        take: 10,
      }),
    ]);

    return NextResponse.json({
      counts: {
        products: productsCount,
        variants: variantsCount,
        images: imagesCount,
        brands: brandsCount,
        categories: categoriesCount,
      },
      recentLogs,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load sync status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
