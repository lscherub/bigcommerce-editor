import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const PREFS_KEY = "app_preferences";

const imageProcessingSchema = z.object({
  defaultFormat: z.enum(["webp", "jpeg", "png"]).default("webp"),
  quality: z.number().int().min(1).max(100).default(85),
  preserveTransparency: z.boolean().default(true),
  jpegBackgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#ffffff"),
  preserveOriginalDimensions: z.boolean().default(true),
  maxWidth: z.number().int().min(64).max(10000).default(2048),
  maxHeight: z.number().int().min(64).max(10000).default(2048),
  preserveOriginalFiles: z.boolean().default(true),
});

const prefsSchema = z.object({
  defaultPageSize: z.number().int().min(25).max(500).optional(),
  syncBatchSize: z.number().int().min(10).max(100).optional(),
  skipConflictsByDefault: z.boolean().optional(),
  columnVisibility: z.record(z.string(), z.boolean()).optional(),
  pinnedColumns: z.record(z.string(), z.boolean()).optional(),
  imageProcessing: imageProcessingSchema.optional(),
});

const DEFAULT_PREFS = {
  defaultPageSize: 100,
  syncBatchSize: 50,
  skipConflictsByDefault: true,
  columnVisibility: {} as Record<string, boolean>,
  pinnedColumns: {} as Record<string, boolean>,
  imageProcessing: {
    defaultFormat: "webp" as const,
    quality: 85,
    preserveTransparency: true,
    jpegBackgroundColor: "#ffffff",
    preserveOriginalDimensions: true,
    maxWidth: 2048,
    maxHeight: 2048,
    preserveOriginalFiles: true,
  },
};

export async function GET() {
  try {
    const row = await prisma.appSetting.findUnique({
      where: { key: PREFS_KEY },
    });
    const stored =
      row?.valueJson && typeof row.valueJson === "object"
        ? (row.valueJson as Record<string, unknown>)
        : {};
    return NextResponse.json({
      preferences: {
        ...DEFAULT_PREFS,
        ...stored,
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

    const existingRow = await prisma.appSetting.findUnique({
      where: { key: PREFS_KEY },
    });
    const existing =
      existingRow?.valueJson && typeof existingRow.valueJson === "object"
        ? (existingRow.valueJson as Record<string, unknown>)
        : {};

    const merged = {
      ...DEFAULT_PREFS,
      ...existing,
      ...parsed.data,
    };

    const updated = await prisma.appSetting.upsert({
      where: { key: PREFS_KEY },
      create: { key: PREFS_KEY, valueJson: merged as object },
      update: { valueJson: merged as object },
    });

    return NextResponse.json({ preferences: updated.valueJson });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save preferences";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
