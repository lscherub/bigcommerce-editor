import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { testPricingAppConnection } from "@/lib/pricing-app/client";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const runIdParam = searchParams.get("runId");
    const statusFilter = searchParams.get("status") ?? "all";
    const brandFilter = searchParams.get("brand") ?? "all";
    const hasSizeInName = searchParams.get("hasSizeInName") ?? "all";
    const excludedFilter = searchParams.get("excluded") ?? "active"; // "active" | "excluded" | "all"
    const sortBy = searchParams.get("sortBy") ?? "matchStatus";
    const sortDir = searchParams.get("sortDir") === "desc" ? "desc" : "asc";
    const search = searchParams.get("search")?.trim() ?? "";
    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
    );
    const pageSize = Math.min(
      250,
      Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "100", 10) || 100)
    );
    const skipConnTest = searchParams.get("skipConnTest") === "true";

    const [connection, recentRuns] = await Promise.all([
      skipConnTest ? Promise.resolve(null) : testPricingAppConnection(),
      prisma.sizeSyncRun.findMany({
        orderBy: { createdAt: "desc" },
        take: 15,
      }),
    ]);

    const activeRun = runIdParam
      ? await prisma.sizeSyncRun.findUnique({ where: { id: runIdParam } })
      : recentRuns[0] ?? null;

    let items: unknown[] = [];
    let totalItems = 0;
    let brands: string[] = [];
    let excludedCount = 0;
    let orderedIds: string[] = [];
    let eligibleIds: string[] = [];

    if (activeRun) {
      // Only surface items tied to an actual BigCommerce product (never Pricing App-only rows)
      const where: Prisma.SizeSyncItemWhereInput = {
        runId: activeRun.id,
        bcProductId: { not: null },
      };
      if (excludedFilter === "active") {
        where.isExcluded = false;
      } else if (excludedFilter === "excluded") {
        where.isExcluded = true;
      }
      if (statusFilter !== "all") {
        where.matchStatus = statusFilter;
      }
      if (brandFilter !== "all") {
        where.brandName = brandFilter === "__none__" ? "" : brandFilter;
      }
      if (hasSizeInName === "yes") {
        where.currentBcName = { endsWith: ")" };
      } else if (hasSizeInName === "no") {
        where.NOT = { currentBcName: { endsWith: ")" } };
      }
      if (search) {
        where.OR = [
          { sku: { contains: search, mode: "insensitive" } },
          { currentBcName: { contains: search, mode: "insensitive" } },
          { pricingProductName: { contains: search, mode: "insensitive" } },
          { brandName: { contains: search, mode: "insensitive" } },
          { sizeDesc: { contains: search, mode: "insensitive" } },
          { interpretedSize: { contains: search, mode: "insensitive" } },
        ];
      }

      const orderBy: Prisma.SizeSyncItemOrderByWithRelationInput[] =
        sortBy === "brandName"
          ? [{ brandName: sortDir }, { sku: "asc" }]
          : sortBy === "sku"
            ? [{ sku: sortDir }]
            : sortBy === "currentBcName"
              ? [{ currentBcName: sortDir }]
              : [{ matchStatus: sortDir }, { sku: "asc" }];

      const [count, rows, allMatchingKeys, brandGroups, exCount] = await Promise.all([
        prisma.sizeSyncItem.count({ where }),
        prisma.sizeSyncItem.findMany({
          where,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        prisma.sizeSyncItem.findMany({
          where,
          orderBy,
          select: {
            id: true,
            isExcluded: true,
            bcProductId: true,
            applyStatus: true,
            matchStatus: true,
            reviewDecision: true,
          },
        }),
        prisma.sizeSyncItem.findMany({
          where: { runId: activeRun.id, bcProductId: { not: null }, brandName: { not: "" } },
          distinct: ["brandName"],
          select: { brandName: true },
          orderBy: { brandName: "asc" },
        }),
        prisma.sizeSyncItem.count({
          where: { runId: activeRun.id, bcProductId: { not: null }, isExcluded: true },
        }),
      ]);
      totalItems = count;
      items = rows;
      orderedIds = allMatchingKeys.map((k) => k.id);
      eligibleIds = allMatchingKeys
        .filter(
          (k) =>
            !k.isExcluded &&
            k.bcProductId !== null &&
            k.applyStatus !== "SUCCESS" &&
            (k.matchStatus === "READY_TO_UPDATE" ||
              (k.matchStatus === "MANUAL_REVIEW" && k.reviewDecision === "APPROVED"))
        )
        .map((k) => k.id);
      brands = brandGroups.map((b) => b.brandName);
      excludedCount = exCount;
    }

    return NextResponse.json({
      connection,
      activeRun,
      recentRuns,
      items,
      meta: {
        brands,
        excludedCount,
        orderedIds,
        eligibleIds,
      },
      pagination: {
        page,
        pageSize,
        total: totalItems,
        totalPages: Math.max(1, Math.ceil(totalItems / pageSize)),
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load size sync status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
