import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  fetchAllPricingAppSizes,
  PricingAppApiError,
} from "@/lib/pricing-app/client";
import { matchPricingCatalogToBigCommerce } from "@/lib/pricing-app/size-matcher";

export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const [pricingRecords, bcProducts] = await Promise.all([
      fetchAllPricingAppSizes(),
      prisma.productCache.findMany({
        select: {
          bcProductId: true,
          sku: true,
          name: true,
        },
      }),
    ]);

    const { items, stats } = matchPricingCatalogToBigCommerce(
      pricingRecords,
      bcProducts
    );

    const run = await prisma.sizeSyncRun.create({
      data: {
        status: "PREVIEW",
        totalPricingRecords: stats.totalPricingRecords,
        exactMatches: stats.exactMatches,
        readyCount: stats.readyCount,
        upToDateCount: stats.upToDateCount,
        manualReviewCount: stats.manualReviewCount,
        unmatchedCount: stats.unmatchedCount,
        missingSizeCount: stats.missingSizeCount,
        ambiguousCount: stats.ambiguousCount,
      },
    });

    // Insert items in chunks of 1000 for large catalogs
    for (let i = 0; i < items.length; i += 1000) {
      const chunk = items.slice(i, i + 1000);
      await prisma.sizeSyncItem.createMany({
        data: chunk.map((it) => ({
          runId: run.id,
          bcProductId: it.bcProductId,
          sku: it.sku,
          pricingProductName: it.pricingProductName,
          currentBcName: it.currentBcName,
          sizeDesc: it.sizeDesc,
          proposedName: it.proposedName,
          matchStatus: it.matchStatus,
          reviewDecision: it.reviewDecision,
          applyStatus: "PENDING",
          errorMessage: it.reason ?? null,
        })),
      });
    }

    return NextResponse.json({ run, stats });
  } catch (err) {
    if (err instanceof PricingAppApiError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Failed to generate size preview";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
