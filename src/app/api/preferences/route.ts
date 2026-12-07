import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const PREFS_KEY = "app_preferences";

const prefsSchema = z.object({
  defaultPageSize: z.number().int().min(25).max(500).default(100),
  syncBatchSize: z.number().int().min(10).max(100).default(50),
  skipConflictsByDefault: z.boolean().default(true),
});

export async function GET() {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: PREFS_KEY },
    });
    return NextResponse.json({
      preferences: row?.valueJson ?? {
        defaultPageSize: 100,
        syncBatchSize: 50,
        skipConflictsByDefault: true,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load preferences";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = prefsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid preferences", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await prisma.appSetting.upsert({
      where: { key: PREFS_KEY },
      create: { key: PREFS_KEY, valueJson: parsed.data as object },
      update: { valueJson: parsed.data as object },
    });

    return NextResponse.json({ preferences: updated.valueJson });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save preferences";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
