import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  ensureCategoriesLoaded,
  listAllRules,
  seedStarterRulesIfNeeded,
} from "@/lib/category-suggestions/server";

export const dynamic = "force-dynamic";

const rulePayloadSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  keywords: z.array(z.string().trim().min(1).max(120)).min(1),
  negativeKeywords: z.array(z.string().trim().min(1).max(120)).default([]),
  searchFields: z
    .array(z.enum(["name", "brandName", "description", "sku"]))
    .min(1)
    .default(["name", "description"]),
  categoryIds: z.array(z.number().int().positive()).min(1),
  matchMode: z.enum(["ANY", "ALL", "PHRASE"]).default("ANY"),
  priority: z.number().int().min(0).max(100).default(10),
  enabled: z.boolean().default(true),
  notes: z.string().max(500).default(""),
});

const patchSchema = z.object({
  id: z.string().min(1),
  enabled: z.boolean().optional(),
  priority: z.number().int().min(0).max(100).optional(),
});

export async function GET() {
  try {
    const categories = await ensureCategoriesLoaded();
    await seedStarterRulesIfNeeded(categories, false);
    const rules = await listAllRules();
    return NextResponse.json({ rules });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load suggestion rules";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    if (body?.action === "seedStarter") {
      const categories = await ensureCategoriesLoaded();
      const added = await seedStarterRulesIfNeeded(categories, true);
      const rules = await listAllRules();
      return NextResponse.json({ added, rules });
    }

    const parsed = rulePayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid rule payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const rule = data.id
      ? await prisma.categorySuggestionRule.update({
          where: { id: data.id },
          data: {
            name: data.name,
            keywords: data.keywords,
            negativeKeywords: data.negativeKeywords,
            searchFields: data.searchFields,
            categoryIds: data.categoryIds,
            matchMode: data.matchMode,
            priority: data.priority,
            enabled: data.enabled,
            notes: data.notes,
          },
        })
      : await prisma.categorySuggestionRule.create({
          data: {
            name: data.name,
            keywords: data.keywords,
            negativeKeywords: data.negativeKeywords,
            searchFields: data.searchFields,
            categoryIds: data.categoryIds,
            matchMode: data.matchMode,
            priority: data.priority,
            enabled: data.enabled,
            notes: data.notes,
          },
        });

    const rules = await listAllRules();
    return NextResponse.json({ rule, rules });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save suggestion rule";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid rule update", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...updates } = parsed.data;
    const rule = await prisma.categorySuggestionRule.update({
      where: { id },
      data: updates,
    });
    const rules = await listAllRules();
    return NextResponse.json({ rule, rules });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update suggestion rule";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing rule id" }, { status: 400 });
    }
    await prisma.categorySuggestionRule.delete({ where: { id } });
    const rules = await listAllRules();
    return NextResponse.json({ ok: true, rules });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete suggestion rule";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
