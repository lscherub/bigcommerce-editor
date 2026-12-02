import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isBigCommerceConfigured } from "@/lib/bigcommerce/client";
import { getStoreInfo } from "@/lib/bigcommerce/catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const dbStatus = { ok: false, error: null as string | null };
  const bcStatus = {
    configured: isBigCommerceConfigured(),
    ok: false,
    store: null as {
      name: string;
      domain: string;
      currency?: string;
      planName?: string;
      status?: string;
    } | null,
    error: null as string | null,
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbStatus.ok = true;
  } catch (err) {
    dbStatus.error =
      err instanceof Error ? err.message : "Database connection failed";
  }

  if (bcStatus.configured) {
    try {
      const store = await getStoreInfo();
      bcStatus.ok = true;
      bcStatus.store = {
        name: store.name,
        domain: store.domain,
        currency: store.currency,
        planName: store.plan_name,
        status: store.status,
      };
    } catch (err) {
      bcStatus.error =
        err instanceof Error ? err.message : "BigCommerce connection failed";
    }
  } else {
    bcStatus.error =
      "BIGCOMMERCE_STORE_HASH or BIGCOMMERCE_ACCESS_TOKEN not set in environment.";
  }

  return NextResponse.json({
    ok: dbStatus.ok && bcStatus.ok,
    database: dbStatus,
    bigcommerce: bcStatus,
    timestamp: new Date().toISOString(),
  });
}
