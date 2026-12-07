import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const brandIdParam = searchParams.get("brandId");
    const visibilityParam = searchParams.get("visibility");
    const imageFilter = searchParams.get("imageFilter"); // "none" | "one" | "has"
    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
    );
    const pageSize = Math.min(
      500,
      Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "100", 10) || 100)
    );
    const sortBy = searchParams.get("sortBy") ?? "bcProductId";
    const sortDir = searchParams.get("sortDir") === "asc" ? "asc" : "desc";

    const where: Prisma.ProductCacheWhereInput = {};

    if (search) {
      const numericId = Number.parseInt(search, 10);
      const orConditions: Prisma.ProductCacheWhereInput[] = [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search, mode: "insensitive" } },
        { brandName: { contains: search, mode: "insensitive" } },
        { upc: { contains: search, mode: "insensitive" } },
        { gtin: { contains: search, mode: "insensitive" } },
      ];
      if (!Number.isNaN(numericId)) {
        orConditions.push({ bcProductId: numericId });
      }
      where.OR = orConditions;
    }

    if (brandIdParam && brandIdParam !== "all") {
      const brandId = Number.parseInt(brandIdParam, 10);
      if (!Number.isNaN(brandId)) {
        where.brandId = brandId;
      }
    }

    if (visibilityParam === "visible") {
      where.isVisible = true;
    } else if (visibilityParam === "hidden") {
      where.isVisible = false;
    }

    if (imageFilter === "none") {
      where.images = { none: {} };
    } else if (imageFilter === "has") {
      where.images = { some: {} };
    } else if (imageFilter === "one") {
      const singleImageGroups = await prisma.imageCache.groupBy({
        by: ["bcProductId"],
        _count: { bcImageId: true },
        having: { bcImageId: { _count: { equals: 1 } } },
      });
      where.bcProductId = {
        in: singleImageGroups.map((g) => g.bcProductId),
      };
    }

    const allowedSortFields: Record<string, string> = {
      bcProductId: "bcProductId",
      name: "name",
      sku: "sku",
      price: "price",
      inventoryLevel: "inventoryLevel",
      brandName: "brandName",
      bcDateModified: "bcDateModified",
    };
    const orderField = allowedSortFields[sortBy] ?? "bcProductId";

    const [total, items, brands, categories] = await Promise.all([
      prisma.productCache.count({ where }),
      prisma.productCache.findMany({
        where,
        include: {
          images: {
            orderBy: [{ isThumbnail: "desc" }, { sortOrder: "asc" }],
          },
          variants: {
            orderBy: { bcVariantId: "asc" },
          },
        },
        orderBy: { [orderField]: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.brandCache.findMany({
        orderBy: { name: "asc" },
        select: { bcBrandId: true, name: true },
      }),
      prisma.categoryCache.findMany({
        orderBy: [{ treeDepth: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
        select: { bcCategoryId: true, parentId: true, name: true },
      }),
    ]);

    return NextResponse.json({
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      meta: {
        brands,
        categories,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to fetch products";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
