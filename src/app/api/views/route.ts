import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const createViewSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1).max(80),
  description: z.string().max(250).optional().default(""),
  columnsJson: z.unknown(),
  filtersJson: z.unknown().optional(),
  sortJson: z.unknown().optional(),
  isDefault: z.boolean().optional().default(false),
});

export async function GET() {
  try {
    const views = await prisma.savedView.findMany({
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    });
    return NextResponse.json({ views });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load views";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createViewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid view payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, name, description, columnsJson, filtersJson, sortJson, isDefault } =
      parsed.data;

    if (isDefault) {
      await prisma.savedView.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }

    const view = id
      ? await prisma.savedView.update({
          where: { id },
          data: {
            name,
            description,
            columnsJson: columnsJson as object,
            filtersJson: (filtersJson ?? null) as object,
            sortJson: (sortJson ?? null) as object,
            isDefault,
          },
        })
      : await prisma.savedView.create({
          data: {
            name,
            description,
            columnsJson: columnsJson as object,
            filtersJson: (filtersJson ?? null) as object,
            sortJson: (sortJson ?? null) as object,
            isDefault,
          },
        });

    return NextResponse.json({ view });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save view";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing view id" }, { status: 400 });
    }
    await prisma.savedView.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete view";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
