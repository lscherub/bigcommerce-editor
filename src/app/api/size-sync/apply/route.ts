import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const applyRequestSchema = z.object({
  runId: z.string().min(1),
  itemIds: z.array(z.string()).optional(),
  retryFailed: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = applyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid apply request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { runId, itemIds, retryFailed } = parsed.data;
    const run = await prisma.sizeSyncRun.findUnique({ where: { id: runId } });
    if (!run) {
      return NextResponse.json({ error: "Sync run not found" }, { status: 404 });
    }

    let eligibleItems;
    if (retryFailed) {
      eligibleItems = await prisma.sizeSyncItem.findMany({
        where: {
          runId,
          applyStatus: "FAILED",
          isExcluded: false,
          bcProductId: { not: null },
        },
      });
    } else if (itemIds && itemIds.length > 0) {
      eligibleItems = await prisma.sizeSyncItem.findMany({
        where: {
          runId,
          id: { in: itemIds },
          isExcluded: false,
          bcProductId: { not: null },
          OR: [
            { matchStatus: "READY_TO_UPDATE" },
            { matchStatus: "MANUAL_REVIEW", reviewDecision: "APPROVED" },
          ],
        },
      });
    } else {
      return NextResponse.json(
        { error: "Select at least one eligible or approved item to update." },
        { status: 400 }
      );
    }

    if (eligibleItems.length === 0) {
      return NextResponse.json(
        {
          error:
            "No eligible items found. Manual Review items must be explicitly approved first.",
        },
        { status: 400 }
      );
    }

    // Create a persistent ProductUpdateJob reusing existing job infrastructure
    const job = await prisma.productUpdateJob.create({
      data: {
        status: "RUNNING",
        totalItems: eligibleItems.length,
        startedAt: new Date(),
        items: {
          create: eligibleItems.map((item) => ({
            bcProductId: item.bcProductId!,
            sku: item.sku,
            targetName: item.currentBcName,
            action: "SIZE_SYNC_NAME",
            status: "PENDING",
            requestJson: {
              sizeSyncItemId: item.id,
              expectedCurrentName: item.currentBcName,
              proposedName: item.proposedName,
              changes: { name: item.proposedName },
              previousValues: { name: item.currentBcName },
              bcPayload: { name: item.proposedName },
            } as object,
          })),
        },
      },
    });

    await prisma.sizeSyncRun.update({
      where: { id: runId },
      data: {
        status: "APPLYING",
        productUpdateJobId: job.id,
      },
    });

    return NextResponse.json({
      jobId: job.id,
      runId,
      totalItems: eligibleItems.length,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to start size sync apply job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
