import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getProduct, updateProduct } from "@/lib/bigcommerce/catalog";
import { upsertProductToCache } from "@/lib/sync/engine";

export const dynamic = "force-dynamic";

const stepSchema = z.object({
  runId: z.string().min(1),
  jobId: z.string().min(1),
  batchSize: z.number().int().min(1).max(15).optional().default(5),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = stepSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid step request" },
        { status: 400 }
      );
    }

    const { runId, jobId, batchSize } = parsed.data;

    const pendingItems = await prisma.jobItemResult.findMany({
      where: { productUpdateJobId: jobId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: batchSize,
    });

    for (const jobItem of pendingItems) {
      await prisma.jobItemResult.update({
        where: { id: jobItem.id },
        data: { status: "RUNNING", attempts: { increment: 1 } },
      });

      const reqData = (jobItem.requestJson ?? {}) as {
        sizeSyncItemId?: string;
        expectedCurrentName?: string;
        proposedName?: string;
      };

      const sizeSyncItemId = reqData.sizeSyncItemId;
      const expectedName = (reqData.expectedCurrentName ?? "").trim();
      const proposedName = (reqData.proposedName ?? "").trim();

      try {
        // 1. Verify live BigCommerce product name has not changed since preview
        const liveProduct = await getProduct(jobItem.bcProductId, "");
        if (liveProduct.name.trim() !== expectedName) {
          const conflictMsg = `Current name in BigCommerce ("${liveProduct.name}") changed since preview ("${expectedName}").`;

          if (sizeSyncItemId) {
            await prisma.sizeSyncItem.update({
              where: { id: sizeSyncItemId },
              data: {
                matchStatus: "MANUAL_REVIEW",
                applyStatus: "CONFLICT",
                currentBcName: liveProduct.name,
                errorMessage: conflictMsg,
              },
            });
          }

          await prisma.editHistory.create({
            data: {
              bcProductId: jobItem.bcProductId,
              sku: jobItem.sku,
              productName: liveProduct.name,
              entityType: "product",
              fieldName: "name",
              previousValue: expectedName,
              newValue: proposedName,
              status: "FAILED",
              errorMessage: conflictMsg,
              jobId,
            },
          });

          await prisma.jobItemResult.update({
            where: { id: jobItem.id },
            data: { status: "FAILED", errorMessage: conflictMsg },
          });
          continue;
        }

        // 2. Update ONLY the product name field in BigCommerce
        await updateProduct(jobItem.bcProductId, { name: proposedName });

        // 3. Refresh product cache from authoritative BigCommerce product
        const freshProduct = await getProduct(
          jobItem.bcProductId,
          "variants,images,custom_fields"
        );
        await upsertProductToCache(freshProduct);

        if (sizeSyncItemId) {
          await prisma.sizeSyncItem.update({
            where: { id: sizeSyncItemId },
            data: {
              matchStatus: "UP_TO_DATE",
              applyStatus: "SUCCESS",
              currentBcName: freshProduct.name,
              errorMessage: null,
            },
          });
        }

        await prisma.editHistory.create({
          data: {
            bcProductId: jobItem.bcProductId,
            sku: jobItem.sku,
            productName: freshProduct.name,
            entityType: "product",
            fieldName: "name",
            previousValue: expectedName,
            newValue: proposedName,
            status: "SUCCESS",
            jobId,
          },
        });

        await prisma.jobItemResult.update({
          where: { id: jobItem.id },
          data: { status: "SUCCESS", errorMessage: null },
        });
      } catch (err) {
        const errorMessage =
          err instanceof Error ? err.message : "BigCommerce update failed";

        if (sizeSyncItemId) {
          await prisma.sizeSyncItem
            .update({
              where: { id: sizeSyncItemId },
              data: {
                applyStatus: "FAILED",
                errorMessage,
              },
            })
            .catch(() => undefined);
        }

        await prisma.editHistory.create({
          data: {
            bcProductId: jobItem.bcProductId,
            sku: jobItem.sku,
            productName: expectedName,
            entityType: "product",
            fieldName: "name",
            previousValue: expectedName,
            newValue: proposedName,
            status: "FAILED",
            errorMessage,
            jobId,
          },
        });

        await prisma.jobItemResult.update({
          where: { id: jobItem.id },
          data: { status: "FAILED", errorMessage },
        });
      }
    }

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

    const job = await prisma.productUpdateJob.update({
      where: { id: jobId },
      data: {
        status: finalStatus,
        processedItems,
        succeededItems: succeededCount,
        failedItems: failedCount,
        completedAt: isDone ? new Date() : undefined,
      },
    });

    const run = await prisma.sizeSyncRun.update({
      where: { id: runId },
      data: {
        status: isDone ? finalStatus : "APPLYING",
        appliedCount: succeededCount,
        failedCount,
      },
    });

    return NextResponse.json({
      job,
      run,
      hasMore: !isDone,
      remainingPending,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to process size sync step";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
