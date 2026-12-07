import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const status = searchParams.get("status") ?? "all";
    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") ?? "1", 10) || 1
    );
    const pageSize = 50;

    const where: Prisma.EditHistoryWhereInput = {};
    if (status !== "all") {
      where.status = status;
    }
    if (search) {
      const numericId = Number.parseInt(search, 10);
      const or: Prisma.EditHistoryWhereInput[] = [
        { sku: { contains: search, mode: "insensitive" } },
        { productName: { contains: search, mode: "insensitive" } },
        { fieldName: { contains: search, mode: "insensitive" } },
      ];
      if (!Number.isNaN(numericId)) or.push({ bcProductId: numericId });
      where.OR = or;
    }

    const [totalEdits, edits, productJobs, imageJobs] = await Promise.all([
      prisma.editHistory.count({ where }),
      prisma.editHistory.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.productUpdateJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          items: {
            where: { status: "FAILED" },
            select: {
              id: true,
              bcProductId: true,
              sku: true,
              targetName: true,
              errorMessage: true,
            },
          },
        },
      }),
      prisma.imageUploadJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 25,
        include: {
          items: {
            where: { status: "FAILED" },
            select: {
              id: true,
              bcProductId: true,
              sku: true,
              targetName: true,
              errorMessage: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      edits,
      pagination: {
        page,
        pageSize,
        total: totalEdits,
        totalPages: Math.max(1, Math.ceil(totalEdits / pageSize)),
      },
      productJobs,
      imageJobs,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load history";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
