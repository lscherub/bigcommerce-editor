import { NextRequest, NextResponse } from "next/server";
import dns from "node:dns/promises";
import net from "node:net";
import { z } from "zod";

export const dynamic = "force-dynamic";

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 15_000;

const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const bodySchema = z.object({
  url: z.string().url().max(2048),
});

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number.parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === "::1" || normalized === "::") return true;
    if (normalized.startsWith("::ffff:")) {
      const v4 = normalized.slice(7);
      if (net.isIPv4(v4)) return isPrivateOrReservedIpv4(v4);
    }
    // fc00::/7 unique local, fe80::/10 link-local, ff00::/8 multicast
    if (
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe8") ||
      normalized.startsWith("fe9") ||
      normalized.startsWith("fea") ||
      normalized.startsWith("feb") ||
      normalized.startsWith("ff")
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS image URLs are allowed.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Local or internal network URLs are not permitted.");
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error("Private or reserved IP addresses are not permitted.");
    }
    return parsed;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve hostname "${hostname}".`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error("URL resolves to a private or reserved network address.");
    }
  }

  return parsed;
}

function detectMimeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }
  // GIF: GIF87a or GIF89a
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return "image/gif";
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }
  // AVIF: ....ftypavif or ....ftypavis
  if (
    buf[4] === 0x66 &&
    buf[5] === 0x74 &&
    buf[6] === 0x79 &&
    buf[7] === 0x70
  ) {
    const brand = buf.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis") {
      return "image/avif";
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid HTTP/HTTPS image URL." },
        { status: 400 }
      );
    }

    let currentUrl = await validatePublicUrl(parsed.data.url);
    let response: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      try {
        response = await fetch(currentUrl.toString(), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: {
            Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5",
            "User-Agent": "GenesisProductManager/1.0",
          },
        });
      } finally {
        clearTimeout(timeout);
      }

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) {
          throw new Error("Redirect response missing Location header.");
        }
        if (hop === MAX_REDIRECTS) {
          throw new Error("Too many redirects while fetching image URL.");
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validatePublicUrl(nextUrl);
        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      return NextResponse.json(
        {
          error: `Remote server returned HTTP ${response?.status ?? "error"}. Please download the image manually and upload it.`,
        },
        { status: 400 }
      );
    }

    const contentTypeHeader =
      response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ??
      "";
    if (contentTypeHeader && !ALLOWED_MIMES.has(contentTypeHeader)) {
      return NextResponse.json(
        {
          error: `URL returned unsupported content type "${contentTypeHeader}". Expected an image (JPEG, PNG, WebP, GIF, or AVIF).`,
        },
        { status: 400 }
      );
    }

    const contentLength = Number.parseInt(
      response.headers.get("content-length") ?? "0",
      10
    );
    if (contentLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "Remote image exceeds the 20 MB size limit." },
        { status: 400 }
      );
    }

    const arrayBuf = await response.arrayBuffer();
    if (arrayBuf.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: "Remote image exceeds the 20 MB size limit." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(arrayBuf);
    const detectedMime = detectMimeByMagicBytes(buffer);
    if (!detectedMime) {
      return NextResponse.json(
        {
          error:
            "The fetched resource does not appear to be a valid JPEG, PNG, WebP, GIF, or AVIF image. Please download and upload it manually.",
        },
        { status: 400 }
      );
    }

    const pathPart = currentUrl.pathname.split("/").pop() || "imported-image";
    const safeFilename = pathPart.replace(/[^a-zA-Z0-9._-]/g, "_") || "imported-image";

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": detectedMime,
        "X-Original-Filename": encodeURIComponent(safeFilename),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to fetch image from URL. Please download and upload it manually.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
