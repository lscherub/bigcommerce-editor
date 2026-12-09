import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { SizeTerminologyMapping } from "@/lib/pricing-app/size-matcher";

export const dynamic = "force-dynamic";

const TERMINOLOGY_KEY = "size_sync_terminology";

const mappingSchema = z.object({
  id: z.string().min(1).max(80).optional(),
  code: z.string().trim().min(1).max(30),
  replacement: z.string().trim().min(1).max(80),
  enabled: z.boolean().default(true),
});

async function readMappings(): Promise<SizeTerminologyMapping[]> {
  const row = await prisma.appSetting.findUnique({
    where: { key: TERMINOLOGY_KEY },
  });
  return Array.isArray(row?.valueJson)
    ? (row.valueJson as unknown as SizeTerminologyMapping[])
    : [];
}

async function writeMappings(list: SizeTerminologyMapping[]) {
  await prisma.appSetting.upsert({
    where: { key: TERMINOLOGY_KEY },
    create: { key: TERMINOLOGY_KEY, valueJson: list as unknown as object },
    update: { valueJson: list as unknown as object },
  });
}

export async function GET() {
  try {
    const mappings = await readMappings();
    return NextResponse.json({ mappings });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load terminology mappings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = mappingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid mapping", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const list = await readMappings();
    const id =
      parsed.data.id ||
      `term_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const entry: SizeTerminologyMapping = {
      id,
      code: parsed.data.code,
      replacement: parsed.data.replacement,
      enabled: parsed.data.enabled,
    };

    const idx = list.findIndex((m) => m.id === id);
    if (idx >= 0) list[idx] = entry;
    else list.push(entry);

    await writeMappings(list);
    return NextResponse.json({ mapping: entry, mappings: list });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save terminology mapping";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing mapping id" }, { status: 400 });
    }
    const list = await readMappings();
    const next = list.filter((m) => m.id !== id);
    await writeMappings(next);
    return NextResponse.json({ ok: true, mappings: next });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete mapping";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
