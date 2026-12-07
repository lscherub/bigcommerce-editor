import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const decisionSchema = z.object({
  itemId: z.string().min(1),
  reviewDecision: z.enum(["PENDING", "APPROVED", "REJECTED"]),
  proposedName: z.string().min(1).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = decisionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid decision payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { itemId, reviewDecision, proposedName } = parsed.data;
    const updated = await prisma.sizeSyncItem.update({
      where: { id: itemId },
      data: {
        reviewDecision,
        ...(proposedName !== undefined ? { proposedName } : {}),
      },
    });

    return NextResponse.json({ item: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save review decision";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
