import "server-only";

export class BigCommerceApiError extends Error {
  public readonly status: number;
  public readonly endpoint: string;
  public readonly details?: unknown;

  constructor(
    message: string,
    status: number,
    endpoint: string,
    details?: unknown
  ) {
    super(message);
    this.name = "BigCommerceApiError";
    this.status = status;
    this.endpoint = endpoint;
    this.details = details;
  }
}

export interface BigCommerceConfig {
  storeHash: string;
  accessToken: string;
}

export function getBigCommerceConfig(): BigCommerceConfig {
  const storeHash = process.env.BIGCOMMERCE_STORE_HASH?.trim();
  const accessToken = process.env.BIGCOMMERCE_ACCESS_TOKEN?.trim();

  if (!storeHash || !accessToken) {
    throw new BigCommerceApiError(
      "BigCommerce API credentials are not configured. Set BIGCOMMERCE_STORE_HASH and BIGCOMMERCE_ACCESS_TOKEN in .env.",
      500,
      "config"
    );
  }

  return { storeHash, accessToken };
}

export function isBigCommerceConfigured(): boolean {
  return Boolean(
    process.env.BIGCOMMERCE_STORE_HASH?.trim() &&
      process.env.BIGCOMMERCE_ACCESS_TOKEN?.trim()
  );
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Lightweight in-process rate-limit tracker for the current serverless invocation
let rateLimitRemaining: number | null = null;
let rateLimitResetAt = 0;

export interface BcFetchOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  version?: "v2" | "v3";
  body?: unknown;
  formData?: FormData;
  query?: Record<string, string | number | boolean | undefined | null>;
  maxRetries?: number;
}

export async function bcFetch<T>(
  path: string,
  options: BcFetchOptions = {}
): Promise<T> {
  const { storeHash, accessToken } = getBigCommerceConfig();
  const {
    method = "GET",
    version = "v3",
    body,
    formData,
    query,
    maxRetries = 4,
  } = options;

  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(
    `https://api.bigcommerce.com/stores/${storeHash}/${version}${cleanPath}`
  );

  if (query) {
    for (const [key, val] of Object.entries(query)) {
      if (val !== undefined && val !== null && val !== "") {
        url.searchParams.set(key, String(val));
      }
    }
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // Respect BigCommerce quota window if nearly exhausted
    if (
      rateLimitRemaining !== null &&
      rateLimitRemaining <= 2 &&
      Date.now() < rateLimitResetAt
    ) {
      const waitMs = Math.min(rateLimitResetAt - Date.now() + 150, 15000);
      if (waitMs > 0) await sleep(waitMs);
    }

    const headers: Record<string, string> = {
      "X-Auth-Token": accessToken,
      Accept: "application/json",
    };

    let requestBody: BodyInit | undefined;
    if (formData) {
      requestBody = formData;
    } else if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      requestBody = JSON.stringify(body);
    }

    let response: Response;
    try {
      response = await fetch(url.toString(), {
        method,
        headers,
        body: requestBody,
        cache: "no-store",
      });
    } catch (networkErr) {
      if (attempt < maxRetries) {
        const backoff = Math.min(1000 * 2 ** attempt + Math.random() * 300, 10000);
        await sleep(backoff);
        continue;
      }
      throw new BigCommerceApiError(
        networkErr instanceof Error
          ? `Network error calling BigCommerce: ${networkErr.message}`
          : "Network error calling BigCommerce",
        503,
        cleanPath
      );
    }

    // Update rate-limit headers if present
    const leftHeader = response.headers.get("X-Rate-Limit-Requests-Left");
    const resetMsHeader = response.headers.get("X-Rate-Limit-Time-Reset-Ms");
    if (leftHeader !== null) {
      const parsed = Number.parseInt(leftHeader, 10);
      if (!Number.isNaN(parsed)) rateLimitRemaining = parsed;
    }
    if (resetMsHeader !== null) {
      const parsedReset = Number.parseInt(resetMsHeader, 10);
      if (!Number.isNaN(parsedReset)) {
        rateLimitResetAt = Date.now() + parsedReset;
      }
    }

    // Handle 429 Too Many Requests
    if (response.status === 429 && attempt < maxRetries) {
      const retryAfterSec = Number.parseFloat(
        response.headers.get("Retry-After") ?? ""
      );
      const resetMs = Number.parseInt(resetMsHeader ?? "", 10);
      const waitMs = !Number.isNaN(resetMs)
        ? Math.min(resetMs + 200, 15000)
        : !Number.isNaN(retryAfterSec)
          ? Math.min(retryAfterSec * 1000 + 200, 15000)
          : Math.min(1500 * 2 ** attempt, 15000);
      await sleep(waitMs);
      continue;
    }

    // Retry transient 5xx responses
    if (response.status >= 500 && attempt < maxRetries) {
      const backoff = Math.min(1000 * 2 ** attempt + Math.random() * 300, 10000);
      await sleep(backoff);
      continue;
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!response.ok) {
      const errObj =
        typeof parsed === "object" && parsed !== null
          ? (parsed as { title?: string; detail?: string; errors?: unknown })
          : null;
      const message =
        errObj?.title ||
        errObj?.detail ||
        `BigCommerce API ${response.status} on ${method} ${cleanPath}`;
      throw new BigCommerceApiError(message, response.status, cleanPath, parsed);
    }

    return parsed as T;
  }

  throw new BigCommerceApiError(
    `Exceeded max retries for ${method} ${cleanPath}`,
    503,
    cleanPath
  );
}
