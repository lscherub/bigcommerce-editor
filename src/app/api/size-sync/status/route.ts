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

    if (activeRun) {
      const where: Prisma.SizeSyncItemWhereInput = { runId: activeRun.id };
      if (statusFilter !== "all") {
        where.matchStatus = statusFilter;
      }
      if (search) {
        where.OR = [
          { sku: { contains: search, mode: "insensitive" } },
          { currentBcName: { contains: search, mode: "insensitive" } },
          { pricingProductName: { contains: search, mode: "insensitive" } },
          { sizeDesc: { contains: search, mode: "insensitive" } },
        ];
      }

      const [count, rows] = await Promise.all([
        prisma.sizeSyncItem.count({ where }),
        prisma.sizeSyncItem.findMany({
          where,
          orderBy: [{ matchStatus: "asc" }, { sku: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);
      totalItems = count;
      items = rows;
    }

    return NextResponse.json({
      connection,
      activeRun,
      recentRuns,
      items,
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
