import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const TEMPLATES_KEY = "image_studio_templates";
const PRESETS_KEY = "image_studio_presets";

const templateSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(80),
  description: z.string().max(250).optional().default(""),
  aspectRatio: z.string().max(20).nullable().optional(),
  maxWidth: z.number().int().min(64).max(10000).nullable().optional(),
  maxHeight: z.number().int().min(64).max(10000).nullable().optional(),
  backgroundColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .optional(),
  outputFormat: z.enum(["webp", "jpeg", "png"]).optional(),
  quality: z.number().int().min(1).max(100).optional(),
  adjustments: z.record(z.string(), z.unknown()).default({}),
});

const presetSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().min(1).max(80),
  adjustments: z.record(z.string(), z.unknown()).default({}),
});

async function readList<T>(key: string): Promise<T[]> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  return Array.isArray(row?.valueJson) ? (row.valueJson as T[]) : [];
}

async function writeList<T>(key: string, list: T[]) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, valueJson: list as unknown as object },
    update: { valueJson: list as unknown as object },
  });
}

export async function GET() {
  try {
    const [templates, presets] = await Promise.all([
      readList<Record<string, unknown>>(TEMPLATES_KEY),
      readList<Record<string, unknown>>(PRESETS_KEY),
    ]);
    return NextResponse.json({ templates, presets });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load image templates";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const kind = body?.kind === "preset" ? "preset" : "template";

    if (kind === "preset") {
      const parsed = presetSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid preset", details: parsed.error.flatten() },
          { status: 400 }
        );
      }
      const list = await readList<Record<string, unknown>>(PRESETS_KEY);
      const id =
        parsed.data.id ||
        `preset_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const entry = { id, name: parsed.data.name, adjustments: parsed.data.adjustments };
      const idx = list.findIndex((p) => p.id === id);
      if (idx >= 0) list[idx] = entry;
      else list.unshift(entry);
      await writeList(PRESETS_KEY, list);
      return NextResponse.json({ preset: entry, presets: list });
    }

    const parsed = templateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid template", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const list = await readList<Record<string, unknown>>(TEMPLATES_KEY);
    const now = new Date().toISOString();
    const id =
      parsed.data.id ||
      `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const existingIdx = list.findIndex((t) => t.id === id);
    const createdAt =
      existingIdx >= 0 && typeof list[existingIdx].createdAt === "string"
        ? (list[existingIdx].createdAt as string)
        : now;

    const entry = {
      ...parsed.data,
      id,
      createdAt,
      updatedAt: now,
    };

    if (existingIdx >= 0) list[existingIdx] = entry;
    else list.unshift(entry);

    await writeList(TEMPLATES_KEY, list);
    return NextResponse.json({ template: entry, templates: list });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save template";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const kind = searchParams.get("kind") === "preset" ? "preset" : "template";
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    const key = kind === "preset" ? PRESETS_KEY : TEMPLATES_KEY;
    const list = await readList<{ id: string }>(key);
    const next = list.filter((item) => item.id !== id);
    await writeList(key, next);
    return NextResponse.json({ ok: true, [kind === "preset" ? "presets" : "templates"]: next });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete template";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
