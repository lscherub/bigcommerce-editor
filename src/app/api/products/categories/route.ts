import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getProduct, updateProduct } from "@/lib/bigcommerce/catalog";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  productIds: z.array(z.number().int().positive()).min(1).max(100),
  categoryIds: z.array(z.number().int().positive()),
  mode: z.enum(["add", "remove", "replace"]).default("add"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid category update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { productIds, categoryIds, mode } = parsed.data;
    const uniqueProductIds = Array.from(new Set(productIds));
    const targetCategoryIds = Array.from(new Set(categoryIds));

    const cached = await prisma.productCache.findMany({
      where: { bcProductId: { in: uniqueProductIds } },
      select: { bcProductId: true, name: true, sku: true, categoryIds: true },
    });
    const cacheById = new Map(cached.map((p) => [p.bcProductId, p]));

    const succeededIds: number[] = [];
    const updatedByProductId: Record<number, number[]> = {};
    const failed: Array<{
      bcProductId: number;
      name: string;
      sku: string;
      error: string;
    }> = [];

    for (const bcProductId of uniqueProductIds) {
      const info = cacheById.get(bcProductId);
      const name = info?.name ?? `Product #${bcProductId}`;
      const sku = info?.sku ?? "";

      try {
        // Fetch live product categories to avoid overwriting recent external changes
        const live = await getProduct(bcProductId, "");
        const existingCats = Array.isArray(live.categories) ? live.categories : [];

        let nextCats: number[];
        if (mode === "add") {
          nextCats = Array.from(new Set([...existingCats, ...targetCategoryIds]));
        } else if (mode === "remove") {
          const toRemove = new Set(targetCategoryIds);
          nextCats = existingCats.filter((id) => !toRemove.has(id));
        } else {
          nextCats = targetCategoryIds;
        }

        // Update ONLY categories on BigCommerce
        await updateProduct(bcProductId, { categories: nextCats });

        await prisma.productCache.updateMany({
          where: { bcProductId },
          data: { categoryIds: nextCats },
        });

        await prisma.editHistory.create({
          data: {
            bcProductId,
            sku,
            productName: name,
            entityType: "product",
            fieldName: "categories",
            previousValue: JSON.stringify(existingCats),
            newValue: JSON.stringify(nextCats),
            status: "SUCCESS",
          },
        });

        succeededIds.push(bcProductId);
        updatedByProductId[bcProductId] = nextCats;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Failed to update categories";
        await prisma.editHistory.create({
          data: {
            bcProductId,
            sku,
            productName: name,
            entityType: "product",
            fieldName: "categories",
            status: "FAILED",
            errorMessage: message,
          },
        });
        failed.push({ bcProductId, name, sku, error: message });
      }
    }

    return NextResponse.json({
      succeededIds,
      updatedByProductId,
      failed,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update product categories";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
