import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const matchRequestSchema = z.object({
  files: z
    .array(
      z.object({
        id: z.string(),
        filename: z.string(),
        hash: z.string().optional(),
      })
    )
    .min(1)
    .max(1000),
});

function stripExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, "").trim();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = matchRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid match request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [products, variants, existingImages] = await Promise.all([
      prisma.productCache.findMany({
        select: {
          bcProductId: true,
          name: true,
          sku: true,
          upc: true,
          gtin: true,
          images: {
            take: 1,
            orderBy: [{ isThumbnail: "desc" }, { sortOrder: "asc" }],
            select: { urlTiny: true },
          },
        },
      }),
      prisma.variantCache.findMany({
        select: { bcProductId: true, sku: true },
      }),
      prisma.imageCache.findMany({
        select: { bcProductId: true, imageFile: true, imageHash: true },
      }),
    ]);

    // Build lookup maps
    type Candidate = {
      bcProductId: number;
      name: string;
      sku: string;
      thumbnailUrl: string | null;
    };

    const productById = new Map<number, Candidate>();
    const exactSkuMap = new Map<string, Candidate[]>();

    const addKey = (key: string, cand: Candidate) => {
      const norm = key.trim().toLowerCase();
      if (!norm) return;
      const list = exactSkuMap.get(norm) ?? [];
      if (!list.some((c) => c.bcProductId === cand.bcProductId)) {
        list.push(cand);
        exactSkuMap.set(norm, list);
      }
    };

    for (const p of products) {
      const cand: Candidate = {
        bcProductId: p.bcProductId,
        name: p.name,
        sku: p.sku,
        thumbnailUrl: p.images[0]?.urlTiny ?? null,
      };
      productById.set(p.bcProductId, cand);
      if (p.sku) addKey(p.sku, cand);
      if (p.upc) addKey(p.upc, cand);
      if (p.gtin) addKey(p.gtin, cand);
    }

    for (const v of variants) {
      const parent = productById.get(v.bcProductId);
      if (parent && v.sku) {
        addKey(v.sku, parent);
      }
    }

    const existingHashSet = new Set(
      existingImages.map((i) => i.imageHash).filter(Boolean) as string[]
    );
    const existingFilesByProduct = new Map<number, Set<string>>();
    for (const img of existingImages) {
      if (!img.imageFile) continue;
      const set = existingFilesByProduct.get(img.bcProductId) ?? new Set();
      set.add(img.imageFile.toLowerCase());
      existingFilesByProduct.set(img.bcProductId, set);
    }

    const allKeys = Array.from(exactSkuMap.keys()).sort(
      (a, b) => b.length - a.length
    );

    const results = parsed.data.files.map((f) => {
      const base = stripExtension(f.filename).toLowerCase();
      let status: "EXACT" | "PREFIX" | "AMBIGUOUS" | "UNMATCHED" = "UNMATCHED";
      let matches: Candidate[] = [];

      // 1. Exact SKU / UPC / GTIN match
      if (exactSkuMap.has(base)) {
        matches = exactSkuMap.get(base)!;
        status = matches.length === 1 ? "EXACT" : "AMBIGUOUS";
      } else {
        // 2. Prefix match (e.g., 07852200456-front or 07852200456_1)
        const token = base.split(/[-_\s.]+/)[0];
        if (token && exactSkuMap.has(token)) {
          matches = exactSkuMap.get(token)!;
          status = matches.length === 1 ? "PREFIX" : "AMBIGUOUS";
        } else {
          // 3. Longest SKU prefix followed by delimiter
          for (const key of allKeys) {
            if (
              key.length >= 4 &&
              (base.startsWith(`${key}-`) ||
                base.startsWith(`${key}_`) ||
                base.startsWith(`${key} `))
            ) {
              matches = exactSkuMap.get(key)!;
              status = matches.length === 1 ? "PREFIX" : "AMBIGUOUS";
              break;
            }
          }
        }
      }

      const assignedProduct = matches.length === 1 ? matches[0] : null;
      const hashDuplicate = Boolean(f.hash && existingHashSet.has(f.hash));
      const filenameDuplicate = Boolean(
        assignedProduct &&
          existingFilesByProduct
            .get(assignedProduct.bcProductId)
            ?.has(f.filename.toLowerCase())
      );

      return {
        id: f.id,
        filename: f.filename,
        status,
        assignedProduct,
        candidates: matches,
        isDuplicateInStore: hashDuplicate || filenameDuplicate,
      };
    });

    return NextResponse.json({ results });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to match filenames";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
