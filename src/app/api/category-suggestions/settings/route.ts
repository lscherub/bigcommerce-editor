import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  getSuggestionSettings,
  saveSuggestionSettings,
} from "@/lib/category-suggestions/server";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  includeParentCategories: z.boolean().optional(),
  feedbackLearningEnabled: z.boolean().optional(),
  action: z.enum(["resetFeedback"]).optional(),
});

export async function GET() {
  try {
    const [settings, feedbackCount] = await Promise.all([
      getSuggestionSettings(),
      prisma.categorySuggestionFeedback.count(),
    ]);
    return NextResponse.json({ settings, feedbackCount });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to load category suggestion settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid settings payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (parsed.data.action === "resetFeedback") {
      await prisma.categorySuggestionFeedback.deleteMany({});
      const settings = await getSuggestionSettings();
      return NextResponse.json({ settings, feedbackCount: 0, reset: true });
    }

    const settings = await saveSuggestionSettings({
      ...(parsed.data.includeParentCategories !== undefined
        ? { includeParentCategories: parsed.data.includeParentCategories }
        : {}),
      ...(parsed.data.feedbackLearningEnabled !== undefined
        ? { feedbackLearningEnabled: parsed.data.feedbackLearningEnabled }
        : {}),
    });

    const feedbackCount = await prisma.categorySuggestionFeedback.count();
    return NextResponse.json({ settings, feedbackCount });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to update category suggestion settings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
