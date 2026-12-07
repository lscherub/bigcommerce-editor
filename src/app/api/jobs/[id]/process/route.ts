import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  getProduct,
  updateProduct,
  updateVariant,
} from "@/lib/bigcommerce/catalog";
import { upsertProductToCache } from "@/lib/sync/engine";

export const dynamic = "force-dynamic";

const processSchema = z.object({
  batchSize: z.number().int().min(1).max(20).optional().default(5),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: jobId } = await context.params;
    const body = await req.json().catch(() => ({}));
    const parsed = processSchema.safeParse(body);
    const batchSize = parsed.success ? parsed.data.batchSize : 5;

    const productJob = await prisma.productUpdateJob.findUnique({
      where: { id: jobId },
    });

    if (!productJob) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (productJob.status === "PENDING") {
      await prisma.productUpdateJob.update({
        where: { id: jobId },
        data: { status: "RUNNING", startedAt: new Date() },
      });
    }

    const pendingItems = await prisma.jobItemResult.findMany({
      where: { productUpdateJobId: jobId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: batchSize,
    });

    for (const item of pendingItems) {
      await prisma.jobItemResult.update({
        where: { id: item.id },
        data: { status: "RUNNING", attempts: { increment: 1 } },
      });

      const reqData = (item.requestJson ?? {}) as {
        changes?: Record<string, unknown>;
        previousValues?: Record<string, unknown>;
        bcPayload?: Record<string, unknown>;
      };

      const bcPayload = reqData.bcPayload ?? {};
      const changes = reqData.changes ?? {};
      const previousValues = reqData.previousValues ?? {};

      try {
        let responseObj: unknown;
        if (item.bcVariantId) {
          responseObj = await updateVariant(
            item.bcProductId,
            item.bcVariantId,
            bcPayload
          );
        } else {
          responseObj = await updateProduct(item.bcProductId, bcPayload);
        }

        // Refresh local cache from authoritative BigCommerce product state
        const freshProduct = await getProduct(
          item.bcProductId,
          "variants,images,custom_fields"
        );
        await upsertProductToCache(freshProduct);

        // Record EditHistory for each modified field
        const historyEntries = Object.entries(changes).map(([field, newVal]) => ({
          bcProductId: item.bcProductId,
          bcVariantId: item.bcVariantId,
          sku: item.sku,
          productName: item.targetName,
          entityType: item.bcVariantId ? "variant" : "product",
          fieldName: field,
          previousValue:
            previousValues[field] === undefined
              ? null
              : String(previousValues[field]),
          newValue: newVal === undefined ? null : String(newVal),
          status: "SUCCESS",
          jobId,
        }));

        if (historyEntries.length > 0) {
          await prisma.editHistory.createMany({ data: historyEntries });
        }

        await prisma.jobItemResult.update({
          where: { id: item.id },
          data: {
            status: "SUCCESS",
            responseJson: responseObj as object,
            errorMessage: null,
          },
        });
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "BigCommerce update failed";

        const historyEntries = Object.entries(changes).map(([field, newVal]) => ({
          bcProductId: item.bcProductId,
          bcVariantId: item.bcVariantId,
          sku: item.sku,
          productName: item.targetName,
          entityType: item.bcVariantId ? "variant" : "product",
          fieldName: field,
          previousValue:
            previousValues[field] === undefined
              ? null
              : String(previousValues[field]),
          newValue: newVal === undefined ? null : String(newVal),
          status: "FAILED",
          errorMessage,
          jobId,
        }));

        if (historyEntries.length > 0) {
          await prisma.editHistory.createMany({ data: historyEntries });
        }

        await prisma.jobItemResult.update({
          where: { id: item.id },
          data: {
            status: "FAILED",
            errorMessage,
          },
        });
      }
    }

    // Recompute job totals
    const [remainingPending, succeededCount, failedCount] = await Promise.all([
      prisma.jobItemResult.count({
        where: { productUpdateJobId: jobId, status: "PENDING" },
      }),
      prisma.jobItemResult.count({
        where: { productUpdateJobId: jobId, status: "SUCCESS" },
      }),
      prisma.jobItemResult.count({
        where: { productUpdateJobId: jobId, status: "FAILED" },
      }),
    ]);

    const processedItems = succeededCount + failedCount;
    const isDone = remainingPending === 0;
    const finalStatus = !isDone
      ? "RUNNING"
      : failedCount === 0
        ? "COMPLETED"
        : succeededCount > 0
          ? "PARTIAL_FAILURE"
          : "FAILED";

    const updatedJob = await prisma.productUpdateJob.update({
      where: { id: jobId },
      data: {
        status: finalStatus,
        processedItems,
        succeededItems: succeededCount,
        failedItems: failedCount,
        completedAt: isDone ? new Date() : undefined,
      },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            bcProductId: true,
            bcVariantId: true,
            sku: true,
            targetName: true,
            status: true,
            errorMessage: true,
          },
        },
      },
    });

    return NextResponse.json({
      job: updatedJob,
      hasMore: !isDone,
      remainingPending,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process job batch";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
