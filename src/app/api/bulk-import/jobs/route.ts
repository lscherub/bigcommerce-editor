import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const createJobSchema = z.object({
  items: z
    .array(
      z.object({
        clientFileId: z.string(),
        bcProductId: z.number().int().positive(),
        sku: z.string().optional().default(""),
        targetName: z.string(),
        filename: z.string(),
        isThumbnail: z.boolean().default(false),
        sortOrder: z.number().int().min(0).default(0),
        imageHash: z.string().optional(),
      })
    )
    .min(1)
    .max(1000),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createJobSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid bulk import job", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const job = await prisma.imageUploadJob.create({
      data: {
        jobType: "BULK_IMPORT",
        status: "RUNNING",
        totalItems: parsed.data.items.length,
        startedAt: new Date(),
        items: {
          create: parsed.data.items.map((item) => ({
            bcProductId: item.bcProductId,
            sku: item.sku,
            targetName: `${item.targetName} — ${item.filename}`,
            action: "UPLOAD_IMAGE",
            status: "PENDING",
            requestJson: {
              clientFileId: item.clientFileId,
              filename: item.filename,
              isThumbnail: item.isThumbnail,
              sortOrder: item.sortOrder,
              imageHash: item.imageHash ?? null,
            } as object,
          })),
        },
      },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    return NextResponse.json({ job });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to create upload job";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
