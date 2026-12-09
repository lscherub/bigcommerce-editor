import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const excludeSchema = z.object({
  runId: z.string().min(1),
  action: z.enum(["exclude", "restore"]),
  itemIds: z.array(z.string()).optional(),
  filters: z
    .object({
      status: z.string().optional(),
      brand: z.string().optional(),
      search: z.string().optional(),
      hasSizeInName: z.enum(["all", "yes", "no"]).optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = excludeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid exclusion payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { runId, action, itemIds, filters } = parsed.data;
    const isExcluded = action === "exclude";

    const where: Prisma.SizeSyncItemWhereInput = {
      runId,
      bcProductId: { not: null },
    };

    if (itemIds && itemIds.length > 0) {
      where.id = { in: itemIds };
    } else if (filters) {
      if (filters.status && filters.status !== "all") {
        where.matchStatus = filters.status;
      }
      if (filters.brand && filters.brand !== "all") {
        where.brandName = filters.brand === "__none__" ? "" : filters.brand;
      }
      if (filters.search?.trim()) {
        const s = filters.search.trim();
        where.OR = [
          { sku: { contains: s, mode: "insensitive" } },
          { currentBcName: { contains: s, mode: "insensitive" } },
          { pricingProductName: { contains: s, mode: "insensitive" } },
          { brandName: { contains: s, mode: "insensitive" } },
          { sizeDesc: { contains: s, mode: "insensitive" } },
        ];
      }
      if (filters.hasSizeInName === "yes") {
        where.currentBcName = { endsWith: ")" };
      } else if (filters.hasSizeInName === "no") {
        where.NOT = { currentBcName: { endsWith: ")" } };
      }
    } else {
      return NextResponse.json(
        { error: "Provide itemIds or filters to update exclusions." },
        { status: 400 }
      );
    }

    const result = await prisma.sizeSyncItem.updateMany({
      where,
      data: { isExcluded },
    });

    return NextResponse.json({
      ok: true,
      updatedCount: result.count,
      isExcluded,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update Size Sync exclusions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
