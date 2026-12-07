import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { getProduct } from "@/lib/bigcommerce/catalog";
import { buildBigCommercePayload } from "@/lib/bigcommerce/field-map";

export const dynamic = "force-dynamic";

const batchItemSchema = z.object({
  bcProductId: z.number().int().positive(),
  bcVariantId: z.number().int().positive().nullable().optional(),
  sku: z.string().optional().default(""),
  targetName: z.string().optional().default(""),
  expectedDateModified: z.string().nullable().optional(),
  changes: z.record(z.string(), z.unknown()),
  previousValues: z.record(z.string(), z.unknown()).optional().default({}),
});

const batchRequestSchema = z.object({
  dryRun: z.boolean().optional().default(false),
  skipConflicting: z.boolean().optional().default(false),
  items: z.array(batchItemSchema).min(1).max(500),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = batchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid batch update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { dryRun, skipConflicting, items } = parsed.data;

    // Validate payloads and filter out empty diffs
    const validatedItems = items
      .map((item) => {
        const entityType = item.bcVariantId ? "variant" : "product";
        const bcPayload = buildBigCommercePayload(item.changes, entityType);
        return {
          ...item,
          entityType,
          bcPayload,
        };
      })
      .filter((item) => Object.keys(item.bcPayload).length > 0);

    if (validatedItems.length === 0) {
      return NextResponse.json(
        { error: "No valid modified fields found in submission." },
        { status: 400 }
      );
    }

    // Conflict detection against live BigCommerce date_modified
    const uniqueProductIds = Array.from(
      new Set(validatedItems.map((i) => i.bcProductId))
    );

    const conflicts: Array<{
      bcProductId: number;
      expectedDateModified: string | null;
      liveDateModified: string | null;
      productName: string;
    }> = [];

    // Check conflicts in bounded concurrency (up to 5 at a time)
    for (let i = 0; i < uniqueProductIds.length; i += 5) {
      const chunk = uniqueProductIds.slice(i, i + 5);
      await Promise.all(
        chunk.map(async (pid) => {
          const matchingItem = validatedItems.find((v) => v.bcProductId === pid);
          if (!matchingItem?.expectedDateModified) return;
          try {
            const live = await getProduct(pid, "");
            const liveTime = live.date_modified
              ? new Date(live.date_modified).getTime()
              : 0;
            const expectedTime = new Date(
              matchingItem.expectedDateModified
            ).getTime();

            if (liveTime > expectedTime + 1000) {
              conflicts.push({
                bcProductId: pid,
                expectedDateModified: matchingItem.expectedDateModified,
                liveDateModified: live.date_modified,
                productName: live.name,
              });
            }
          } catch {
            // If product fetch fails during dryRun, let actual job handle or surface error
          }
        })
      );
    }

    if (dryRun) {
      return NextResponse.json({
        dryRun: true,
        totalItems: validatedItems.length,
        conflicts,
      });
    }

    const conflictProductIds = new Set(conflicts.map((c) => c.bcProductId));
    const itemsToEnqueue = skipConflicting
      ? validatedItems.filter((i) => !conflictProductIds.has(i.bcProductId))
      : validatedItems;

    if (itemsToEnqueue.length === 0) {
      return NextResponse.json(
        { error: "All modified items were skipped due to conflicts." },
        { status: 409 }
      );
    }

    // Create persistent ProductUpdateJob + JobItemResult records
    const job = await prisma.productUpdateJob.create({
      data: {
        status: "PENDING",
        totalItems: itemsToEnqueue.length,
        processedItems: 0,
        succeededItems: 0,
        failedItems: 0,
        items: {
          create: itemsToEnqueue.map((item) => ({
            bcProductId: item.bcProductId,
            bcVariantId: item.bcVariantId ?? null,
            sku: item.sku,
            targetName: item.targetName,
            action: item.bcVariantId ? "UPDATE_VARIANT" : "UPDATE_PRODUCT",
            status: "PENDING",
            requestJson: {
              changes: item.changes,
              previousValues: item.previousValues,
              bcPayload: item.bcPayload,
            } as object,
          })),
        },
      },
      include: {
        items: {
          select: {
            id: true,
            bcProductId: true,
            bcVariantId: true,
            sku: true,
            targetName: true,
            status: true,
          },
        },
      },
    });

    return NextResponse.json({
      jobId: job.id,
      totalItems: job.totalItems,
      conflicts,
      items: job.items,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create update job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
