import "server-only";

export class PricingAppApiError extends Error {
  public readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "PricingAppApiError";
    this.status = status;
  }
}

export interface PricingAppRecord {
  sku: string;
  sizeDesc: string;
  name: string;
}

export function isPricingAppConfigured(): boolean {
  return Boolean(
    process.env.PRICING_APP_API_URL?.trim() &&
      process.env.PRICING_APP_API_KEY?.trim()
  );
}

function getPricingAppConfig(): { baseUrl: string; apiKey: string } {
  const rawUrl = process.env.PRICING_APP_API_URL?.trim();
  const apiKey = process.env.PRICING_APP_API_KEY?.trim();

  if (!rawUrl || !apiKey) {
    throw new PricingAppApiError(
      "Pricing App credentials are not configured. Set PRICING_APP_API_URL and PRICING_APP_API_KEY in .env.",
      500
    );
  }

  const baseUrl = rawUrl.replace(/\/+$/, "");
  return { baseUrl, apiKey };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface RawPageResult {
  records: PricingAppRecord[];
  hasMore: boolean;
  nextPage: number | null;
  nextCursor: string | null;
  totalCount: number | null;
}

function extractStringField(
  obj: Record<string, unknown>,
  keys: string[]
): string {
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null) {
      return String(val);
    }
  }
  return "";
}

function normalizePagePayload(
  json: unknown,
  currentPage: number,
  pageSize: number
): RawPageResult {
  if (!json || typeof json !== "object") {
    return {
      records: [],
      hasMore: false,
      nextPage: null,
      nextCursor: null,
      totalCount: null,
    };
  }

  const root = json as Record<string, unknown>;
  const rawArray = Array.isArray(root.data)
    ? root.data
    : Array.isArray(root.items)
      ? root.items
      : Array.isArray(root.records)
        ? root.records
        : Array.isArray(root.products)
          ? root.products
          : Array.isArray(json)
            ? json
            : [];

  const records: PricingAppRecord[] = [];
  for (const entry of rawArray) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const sku = extractStringField(obj, ["sku", "SKU", "item_sku", "productSku"]).trim();
    const sizeDesc = extractStringField(obj, [
      "sizeDesc",
      "size_desc",
      "Size Desc",
      "sizeDescription",
      "size_description",
      "size",
    ]).trim();
    const name = extractStringField(obj, [
      "name",
      "productName",
      "product_name",
      "description",
      "title",
    ]).trim();

    records.push({ sku, sizeDesc, name });
  }

  const meta =
    (root.meta as Record<string, unknown> | undefined)?.pagination ??
    root.pagination ??
    root.meta ??
    root;
  const p = (meta && typeof meta === "object" ? meta : {}) as Record<
    string,
    unknown
  >;

  const totalCount =
    typeof p.total === "number"
      ? p.total
      : typeof p.totalCount === "number"
        ? p.totalCount
        : typeof p.total_records === "number"
          ? p.total_records
          : null;

  const totalPages =
    typeof p.totalPages === "number"
      ? p.totalPages
      : typeof p.total_pages === "number"
        ? p.total_pages
        : totalCount !== null
          ? Math.ceil(totalCount / pageSize)
          : null;

  const nextCursor =
    typeof p.nextCursor === "string"
      ? p.nextCursor
      : typeof p.next_cursor === "string"
        ? p.next_cursor
        : null;

  let hasMore = false;
  if (typeof p.hasMore === "boolean") {
    hasMore = p.hasMore;
  } else if (typeof p.has_more === "boolean") {
    hasMore = p.has_more;
  } else if (nextCursor) {
    hasMore = true;
  } else if (totalPages !== null) {
    hasMore = currentPage < totalPages;
  } else {
    hasMore = records.length >= pageSize;
  }

  return {
    records,
    hasMore: hasMore && records.length > 0,
    nextPage: hasMore ? currentPage + 1 : null,
    nextCursor,
    totalCount,
  };
}

async function fetchPricingPage(params: {
  page: number;
  limit: number;
  cursor?: string | null;
}): Promise<RawPageResult> {
  const { baseUrl, apiKey } = getPricingAppConfig();
  const url = new URL(`${baseUrl}/api/integrations/bigcommerce/product-sizes`);
  url.searchParams.set("page", String(params.page));
  url.searchParams.set("limit", String(params.limit));
  if (params.cursor) {
    url.searchParams.set("cursor", params.cursor);
  }

  const maxRetries = 3;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      if (attempt < maxRetries) {
        await sleep(800 * 2 ** attempt);
        continue;
      }
      const msg =
        err instanceof Error ? err.message : "Network error or timeout";
      throw new PricingAppApiError(
        `Failed to reach Pricing App API: ${msg}`,
        503
      );
    }

    if (response.status === 401 || response.status === 403) {
      throw new PricingAppApiError(
        "Pricing App authentication failed (401/403). Verify PRICING_APP_API_KEY.",
        response.status
      );
    }

    if ((response.status === 429 || response.status >= 500) && attempt < maxRetries) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const errObj =
        parsed && typeof parsed === "object"
          ? (parsed as { error?: string; message?: string })
          : null;
      throw new PricingAppApiError(
        errObj?.error ||
          errObj?.message ||
          `Pricing App API returned HTTP ${response.status}`,
        response.status
      );
    }

    return normalizePagePayload(parsed, params.page, params.limit);
  }

  throw new PricingAppApiError("Exceeded retries calling Pricing App API", 503);
}

export async function testPricingAppConnection(): Promise<{
  configured: boolean;
  ok: boolean;
  totalRecords: number | null;
  error: string | null;
}> {
  if (!isPricingAppConfigured()) {
    return {
      configured: false,
      ok: false,
      totalRecords: null,
      error:
        "PRICING_APP_API_URL or PRICING_APP_API_KEY is not set in environment.",
    };
  }

  try {
    const res = await fetchPricingPage({ page: 1, limit: 1 });
    return {
      configured: true,
      ok: true,
      totalRecords: res.totalCount,
      error: null,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      totalRecords: null,
      error: err instanceof Error ? err.message : "Connection test failed",
    };
  }
}

export async function fetchAllPricingAppSizes(): Promise<PricingAppRecord[]> {
  const all: PricingAppRecord[] = [];
  const pageSize = 500;
  let page = 1;
  let cursor: string | null = null;
  const maxPages = 200; // Safety cap (100,000 records)

  while (page <= maxPages) {
    const res = await fetchPricingPage({ page, limit: pageSize, cursor });
    all.push(...res.records);
    if (!res.hasMore) break;
    cursor = res.nextCursor;
    page = res.nextPage ?? page + 1;
  }

  return all;
}
