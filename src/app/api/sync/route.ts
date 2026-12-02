import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runCatalogSyncStep } from "@/lib/sync/engine";
import { BigCommerceApiError } from "@/lib/bigcommerce/client";

export const dynamic = "force-dynamic";

const syncRequestSchema = z.object({
  page: z.number().int().min(1).optional().default(1),
  limit: z.number().int().min(1).max(100).optional().default(50),
  syncLogId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = syncRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid sync parameters", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await runCatalogSyncStep(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BigCommerceApiError) {
      return NextResponse.json(
        { error: err.message, status: err.status, endpoint: err.endpoint },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 }
      );
    }
    const message = err instanceof Error ? err.message : "Catalog sync failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
