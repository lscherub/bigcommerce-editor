import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const feedbackItemSchema = z.object({
  bcProductId: z.number().int().positive(),
  productName: z.string().max(300).default(""),
  brandName: z.string().max(200).default(""),
  categoryId: z.number().int().positive(),
  ruleId: z.string().min(1).nullable().optional(),
  action: z.enum(["ACCEPTED", "REJECTED", "MANUAL_ADD", "MANUAL_REMOVE"]),
  matchedKeywords: z.array(z.string().max(120)).default([]),
});

const requestSchema = z.object({
  items: z.array(feedbackItemSchema).min(1).max(500),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid feedback payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await prisma.categorySuggestionFeedback.createMany({
      data: parsed.data.items.map((item) => ({
        bcProductId: item.bcProductId,
        productName: item.productName,
        brandName: item.brandName,
        categoryId: item.categoryId,
        ruleId: item.ruleId ?? null,
        action: item.action,
        matchedKeywords: item.matchedKeywords,
      })),
    });

    return NextResponse.json({ recorded: parsed.data.items.length });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to record feedback";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
