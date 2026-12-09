import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { deleteProduct } from "@/lib/bigcommerce/catalog";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const filtersSchema = z.object({
  search: z.string().optional(),
  brandId: z.string().optional(),
  visibility: z.string().optional(),
  imageFilter: z.string().optional(),
});

const requestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("preview"),
    productIds: z.array(z.number().int().positive()).optional(),
    filters: filtersSchema.optional(),
  }),
  z.object({
    mode: z.literal("execute"),
    productIds: z.array(z.number().int().positive()).min(1).max(100),
  }),
]);

async function buildFilterWhere(
  filters: z.infer<typeof filtersSchema>
): Promise<Prisma.ProductCacheWhereInput> {
  const where: Prisma.ProductCacheWhereInput = {};
  const search = filters.search?.trim() ?? "";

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

  if (filters.brandId && filters.brandId !== "all") {
    const brandId = Number.parseInt(filters.brandId, 10);
    if (!Number.isNaN(brandId)) {
      where.brandId = brandId;
    }
  }

  if (filters.visibility === "visible") {
    where.isVisible = true;
  } else if (filters.visibility === "hidden") {
    where.isVisible = false;
  }

  if (filters.imageFilter === "none") {
    where.images = { none: {} };
  } else if (filters.imageFilter === "has") {
    where.images = { some: {} };
  } else if (filters.imageFilter === "one") {
    const singleImageGroups = await prisma.imageCache.groupBy({
      by: ["bcProductId"],
      _count: { bcImageId: true },
      having: { bcImageId: { _count: { equals: 1 } } },
    });
    where.bcProductId = {
      in: singleImageGroups.map((g) => g.bcProductId),
    };
  }

  return where;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid delete request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.mode === "preview") {
      let where: Prisma.ProductCacheWhereInput;
      if (parsed.data.productIds && parsed.data.productIds.length > 0) {
        where = { bcProductId: { in: parsed.data.productIds } };
      } else if (parsed.data.filters) {
        where = await buildFilterWhere(parsed.data.filters);
      } else {
        return NextResponse.json(
          { error: "Provide productIds or filters to preview deletion." },
          { status: 400 }
        );
      }

      const matching = await prisma.productCache.findMany({
        where,
        select: {
          bcProductId: true,
          name: true,
          sku: true,
          brandName: true,
        },
        orderBy: { bcProductId: "desc" },
      });

      return NextResponse.json({
        totalCount: matching.length,
        productIds: matching.map((m) => m.bcProductId),
        sample: matching.slice(0, 10),
      });
    }

    // mode === "execute"
    const targetIds = Array.from(new Set(parsed.data.productIds));
    const cachedProducts = await prisma.productCache.findMany({
      where: { bcProductId: { in: targetIds } },
      select: { bcProductId: true, name: true, sku: true },
    });
    const byId = new Map(cachedProducts.map((p) => [p.bcProductId, p]));

    const succeededIds: number[] = [];
    const failed: Array<{
      bcProductId: number;
      name: string;
      sku: string;
      error: string;
    }> = [];

    for (const bcProductId of targetIds) {
      const info = byId.get(bcProductId);
      const name = info?.name ?? `Product #${bcProductId}`;
      const sku = info?.sku ?? "";

      try {
        await deleteProduct(bcProductId);
        await prisma.productCache.deleteMany({ where: { bcProductId } });
        await prisma.editHistory.create({
          data: {
            bcProductId,
            sku,
            productName: name,
            entityType: "product",
            fieldName: "product_delete",
            previousValue: name,
            newValue: "DELETED",
            status: "SUCCESS",
          },
        });
        succeededIds.push(bcProductId);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "BigCommerce deletion failed";
        await prisma.editHistory.create({
          data: {
            bcProductId,
            sku,
            productName: name,
            entityType: "product",
            fieldName: "product_delete",
            previousValue: name,
            status: "FAILED",
            errorMessage: message,
          },
        });
        failed.push({ bcProductId, name, sku, error: message });
      }
    }

    return NextResponse.json({
      succeededIds,
      failed,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process product deletion";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
