import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { suggestCategoriesForProduct } from "@/lib/category-suggestions/matcher";
import {
  ensureCategoriesLoaded,
  getFeedbackAggregates,
  getSuggestionSettings,
  listAllRules,
  seedStarterRulesIfNeeded,
} from "@/lib/category-suggestions/server";
import type { ProductInput } from "@/lib/category-suggestions/types";

export const dynamic = "force-dynamic";

const liveProductSchema = z.object({
  bcProductId: z.number().int().nonnegative().default(0),
  name: z.string(),
  brandName: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  sku: z.string().nullable().optional(),
  categoryIds: z.array(z.number().int().positive()).optional(),
});

const suggestRequestSchema = z.object({
  productIds: z.array(z.number().int().positive()).max(200).optional(),
  product: liveProductSchema.optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = suggestRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid suggest payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { productIds, product } = parsed.data;
    if (!product && (!productIds || productIds.length === 0)) {
      return NextResponse.json(
        { error: "Provide either productIds or a product payload" },
        { status: 400 }
      );
    }

    const categories = await ensureCategoriesLoaded();
    await seedStarterRulesIfNeeded(categories, false);

    const [rules, settings, feedbackAggregates] = await Promise.all([
      listAllRules(),
      getSuggestionSettings(),
      getFeedbackAggregates(),
    ]);

    const targets: ProductInput[] = [];
    if (product) {
      targets.push(product);
    } else if (productIds && productIds.length > 0) {
      const uniqueIds = Array.from(new Set(productIds));
      const cachedProducts = await prisma.productCache.findMany({
        where: { bcProductId: { in: uniqueIds } },
        select: {
          bcProductId: true,
          name: true,
          brandName: true,
          description: true,
          sku: true,
          categoryIds: true,
        },
      });
      const byId = new Map(cachedProducts.map((p) => [p.bcProductId, p]));
      for (const id of uniqueIds) {
        const p = byId.get(id);
        if (p) targets.push(p);
      }
    }

    const results = targets.map((target) =>
      suggestCategoriesForProduct(target, rules, categories, {
        feedbackAggregates,
        settings,
      })
    );

    const withSuggestions = results.filter((r) => r.suggestions.length > 0).length;
    const withoutSuggestions = results.length - withSuggestions;
    const totalSuggestedAssignments = results.reduce(
      (sum, r) =>
        sum + r.suggestions.filter((s) => !s.isAlreadyAssigned).length,
      0
    );

    return NextResponse.json({
      results,
      summary: {
        totalAnalyzed: results.length,
        withSuggestions,
        withoutSuggestions,
        needsManualReview: withoutSuggestions,
        totalSuggestedAssignments,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate suggestions";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
