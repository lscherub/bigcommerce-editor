import type { PricingAppRecord } from "./client";

export type SizeMatchStatus =
  | "READY_TO_UPDATE"
  | "UP_TO_DATE"
  | "MANUAL_REVIEW"
  | "MISSING_SIZE"
  | "UNMATCHED_SKU"
  | "AMBIGUOUS_MATCH";

export interface SizeTerminologyMapping {
  id: string;
  code: string;
  replacement: string;
  enabled: boolean;
}

export interface BcProductSummaryForSize {
  bcProductId: number;
  sku: string;
  name: string;
  brandName?: string | null;
}

export interface SizeMatchEvaluation {
  bcProductId: number | null;
  sku: string;
  brandName: string;
  pricingProductName: string;
  currentBcName: string;
  sizeDesc: string;
  interpretedSize: string;
  proposedName: string;
  matchStatus: SizeMatchStatus;
  reviewDecision: "PENDING" | "APPROVED" | "REJECTED";
  reason?: string;
}

const SIZE_UNIT_REGEX =
  /(?:^|[\s(])(\d+(?:\.\d+)?)\s*(fl\.?\s*oz\.?|oz|lbs?|kg|mcg|mg|g|ml|l|capsules?|caps?|tablets?|tabs?|softgels?|sg|vcp|vcap|gum|pow|liq|servings?|serv|packets?|pkts?|packs?|ct|count|bars?|chews?|gummies?|scoops?|sticks?|sachets?|vials?|drops?)\b\)?/gi;

const UNIT_ALIASES: Record<string, string> = {
  lbs: "lb",
  "fl. oz.": "fl oz",
  "fl. oz": "fl oz",
  "fl oz.": "fl oz",
  floz: "fl oz",
  caps: "capsules",
  cap: "capsules",
  capsule: "capsules",
  tabs: "tablets",
  tab: "tablets",
  tablet: "tablets",
  sg: "softgels",
  softgel: "softgels",
  vcp: "veggie capsules",
  "veggie capsules": "veggie capsules",
  vcap: "vegetable capsules",
  "vegetable capsules": "vegetable capsules",
  serv: "servings",
  serving: "servings",
  pkts: "packets",
  pkt: "packets",
  packet: "packets",
  pack: "packs",
  ct: "count",
  bar: "bars",
  chew: "chews",
  gummy: "gummies",
  scoop: "scoops",
  stick: "sticks",
  sachet: "sachets",
  vial: "vials",
  drop: "drops",
};

export function normalizeSizeExpression(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[()]/g, "")
    .replace(/\s+/g, " ");

  const m = cleaned.match(/^(\d+(?:\.\d+)?)\s*([a-z.\s]+)$/);
  if (!m) return cleaned;

  const num = String(Number.parseFloat(m[1]));
  const rawUnit = m[2].trim().replace(/\.+$/, "");
  const unit = UNIT_ALIASES[rawUnit] ?? rawUnit;
  return `${num}${unit}`;
}

export function applyTerminologyMapping(
  sizeDesc: string,
  mappings: SizeTerminologyMapping[] = []
): { interpretedSize: string; ambiguous: boolean; reason?: string } {
  const trimmed = sizeDesc.trim();
  if (!trimmed) return { interpretedSize: "", ambiguous: false };

  const enabled = mappings.filter(
    (m) => m.enabled && m.code.trim().length > 0 && m.replacement.trim().length > 0
  );
  if (enabled.length === 0) {
    return { interpretedSize: trimmed, ambiguous: false };
  }

  // Match a numeric/unit prefix followed by a trailing alphabetic code at the end
  // e.g. "60VCP", "90 CAP", "120SG", "2x60VCP"
  const match = trimmed.match(/^(.*\d)\s*([A-Za-z]+)$/);
  if (!match) {
    return { interpretedSize: trimmed, ambiguous: false };
  }

  const prefix = match[1].trim();
  const code = match[2].trim().toLowerCase();

  const codeMatches = enabled.filter(
    (m) => m.code.trim().toLowerCase() === code
  );

  if (codeMatches.length > 1) {
    return {
      interpretedSize: trimmed,
      ambiguous: true,
      reason: `Ambiguous terminology mapping for code "${match[2]}" (${codeMatches.map((c) => c.replacement).join(" / ")}).`,
    };
  }

  if (codeMatches.length === 1) {
    return {
      interpretedSize: `${prefix} ${codeMatches[0].replacement.trim()}`,
      ambiguous: false,
    };
  }

  return { interpretedSize: trimmed, ambiguous: false };
}

interface DetectedSize {
  rawMatch: string;
  normalized: string;
  startIndex: number;
  endIndex: number;
}

export function detectSizesInName(productName: string): DetectedSize[] {
  const matches: DetectedSize[] = [];
  const regex = new RegExp(SIZE_UNIT_REGEX.source, "gi");
  let match: RegExpExecArray | null;

  while ((match = regex.exec(productName)) !== null) {
    const full = match[0];
    const numPart = match[1];
    const unitPart = match[2];
    const normalized = normalizeSizeExpression(`${numPart} ${unitPart}`);

    const leadingSpaces = full.length - full.trimStart().length;
    matches.push({
      rawMatch: full.trimStart(),
      normalized,
      startIndex: match.index + leadingSpaces,
      endIndex: match.index + full.length,
    });
  }

  return matches;
}

function looksLikePackageSize(text: string): boolean {
  return /^\d+(?:\.\d+)?\s*[A-Za-z]/.test(text.trim());
}

export function evaluateProductSizeMatch(
  bcProduct: BcProductSummaryForSize,
  pricingRecord: PricingAppRecord,
  mappings: SizeTerminologyMapping[] = []
): SizeMatchEvaluation {
  const sizeDesc = pricingRecord.sizeDesc.trim();
  const currentName = bcProduct.name.trim();
  const brandName = (bcProduct.brandName ?? "").trim();

  // Treat empty string and sentinel "NULL"/"null" as blank sizeDesc
  if (!sizeDesc || sizeDesc.toLowerCase() === "null") {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      brandName,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc: "",
      interpretedSize: "",
      proposedName: currentName,
      matchStatus: "MISSING_SIZE",
      reviewDecision: "PENDING",
      reason: "Pricing App Size Desc is blank.",
    };
  }

  const mapped = applyTerminologyMapping(sizeDesc, mappings);
  const displayedSize = mapped.interpretedSize || sizeDesc;

  const normOrig = normalizeSizeExpression(sizeDesc);
  const normDisp = normalizeSizeExpression(displayedSize);

  // 1. Check trailing parenthesized segment at the very end of currentName: e.g. "... (60VCP)" or "... (60 Veggie Capsules)"
  const trailingParenMatch = currentName.match(/\s*\(([^()]+)\)\s*$/);
  if (trailingParenMatch) {
    const inner = trailingParenMatch[1].trim();
    const normInner = normalizeSizeExpression(inner);

    if (
      normInner === normOrig ||
      normInner === normDisp ||
      inner.toLowerCase() === sizeDesc.toLowerCase() ||
      inner.toLowerCase() === displayedSize.toLowerCase()
    ) {
      return {
        bcProductId: bcProduct.bcProductId,
        sku: bcProduct.sku,
        brandName,
        pricingProductName: pricingRecord.name,
        currentBcName: currentName,
        sizeDesc,
        interpretedSize: displayedSize,
        proposedName: currentName,
        matchStatus: "UP_TO_DATE",
        reviewDecision: "PENDING",
        reason: `Product name already ends with "(${inner})".`,
      };
    }

    // If trailing parentheses look like a different package size, flag for Manual Review (never silently replace!)
    if (looksLikePackageSize(inner)) {
      return {
        bcProductId: bcProduct.bcProductId,
        sku: bcProduct.sku,
        brandName,
        pricingProductName: pricingRecord.name,
        currentBcName: currentName,
        sizeDesc,
        interpretedSize: displayedSize,
        proposedName: `${currentName} (${displayedSize})`,
        matchStatus: "MANUAL_REVIEW",
        reviewDecision: "PENDING",
        reason: `Existing trailing size "(${inner})" differs from "${displayedSize}".`,
      };
    }
  }

  // 2. Check if currentName already ends with the size (without parentheses)
  const escapedOrig = sizeDesc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedDisp = displayedSize.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const trailingPlainRegex = new RegExp(
    `(?:^|\\s)(?:${escapedOrig}|${escapedDisp})\\s*$`,
    "i"
  );
  if (trailingPlainRegex.test(currentName)) {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      brandName,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc,
      interpretedSize: displayedSize,
      proposedName: currentName,
      matchStatus: "UP_TO_DATE",
      reviewDecision: "PENDING",
      reason: `Product name already ends with "${displayedSize}".`,
    };
  }

  // 3. Non-destructive append: preserve the entire existing BigCommerce name
  // and append (${displayedSize}) at the end. NEVER replace strengths like "500 mg".
  const proposedName = `${currentName} (${displayedSize})`.trim();

  if (mapped.ambiguous) {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      brandName,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc,
      interpretedSize: displayedSize,
      proposedName,
      matchStatus: "MANUAL_REVIEW",
      reviewDecision: "PENDING",
      reason: mapped.reason,
    };
  }

  return {
    bcProductId: bcProduct.bcProductId,
    sku: bcProduct.sku,
    brandName,
    pricingProductName: pricingRecord.name,
    currentBcName: currentName,
    sizeDesc,
    interpretedSize: displayedSize,
    proposedName,
    matchStatus: "READY_TO_UPDATE",
    reviewDecision: "PENDING",
  };
}

export function matchPricingCatalogToBigCommerce(
  pricingRecords: PricingAppRecord[],
  bcProducts: BcProductSummaryForSize[],
  mappings: SizeTerminologyMapping[] = []
): {
  items: SizeMatchEvaluation[];
  stats: {
    totalBcProducts: number;
    totalPricingRecords: number;
    exactMatches: number;
    readyCount: number;
    upToDateCount: number;
    manualReviewCount: number;
    unmatchedCount: number;
    unmatchedPricingCount: number;
    missingSizeCount: number;
    ambiguousCount: number;
  };
} {
  // Index BigCommerce products by exact string SKU (preserving leading zeros)
  const bcBySku = new Map<string, BcProductSummaryForSize[]>();
  for (const p of bcProducts) {
    const sku = p.sku.trim();
    if (!sku) continue;
    const list = bcBySku.get(sku) ?? [];
    list.push(p);
    bcBySku.set(sku, list);
  }

  // Index Pricing App inventory by exact string SKU (preserving leading zeros)
  const pricingBySku = new Map<string, PricingAppRecord[]>();
  for (const r of pricingRecords) {
    const sku = r.sku.trim();
    if (!sku) continue;
    const list = pricingBySku.get(sku) ?? [];
    list.push(r);
    pricingBySku.set(sku, list);
  }

  const items: SizeMatchEvaluation[] = [];
  let exactMatches = 0;
  let readyCount = 0;
  let upToDateCount = 0;
  let manualReviewCount = 0;
  let unmatchedBcCount = 0;
  let missingSizeCount = 0;
  let ambiguousCount = 0;

  // Iterate over BigCommerce as the primary dataset and take the intersection
  // with Pricing App inventory. Pricing App-only SKUs never become SizeSyncItems.
  for (const [sku, bcList] of bcBySku.entries()) {
    const pList = pricingBySku.get(sku) ?? [];

    if (pList.length === 0) {
      // BigCommerce product has no matching SKU in Pricing App: count for diagnostics only
      unmatchedBcCount += bcList.length;
      continue;
    }

    const distinctSizes = new Set(
      pList.map((r) => r.sizeDesc.trim()).filter(Boolean)
    );
    if (bcList.length > 1 || distinctSizes.size > 1) {
      ambiguousCount++;
      items.push({
        bcProductId: bcList[0].bcProductId,
        sku,
        brandName: (bcList[0].brandName ?? "").trim(),
        pricingProductName: pList[0].name,
        currentBcName: bcList.map((b) => `#${b.bcProductId}: ${b.name}`).join(" | "),
        sizeDesc: Array.from(distinctSizes).join(" / "),
        interpretedSize: "",
        proposedName: "",
        matchStatus: "AMBIGUOUS_MATCH",
        reviewDecision: "PENDING",
        reason:
          bcList.length > 1
            ? `Multiple BigCommerce products (${bcList.length}) share SKU "${sku}".`
            : `Multiple Pricing App records with different sizes share SKU "${sku}".`,
      });
      continue;
    }

    exactMatches++;
    const evalResult = evaluateProductSizeMatch(bcList[0], pList[0], mappings);
    items.push(evalResult);

    if (evalResult.matchStatus === "READY_TO_UPDATE") readyCount++;
    else if (evalResult.matchStatus === "UP_TO_DATE") upToDateCount++;
    else if (evalResult.matchStatus === "MANUAL_REVIEW") manualReviewCount++;
    else if (evalResult.matchStatus === "MISSING_SIZE") missingSizeCount++;
  }

  let unmatchedPricingCount = 0;
  for (const sku of pricingBySku.keys()) {
    if (!bcBySku.has(sku)) unmatchedPricingCount++;
  }

  return {
    items,
    stats: {
      totalBcProducts: bcProducts.length,
      totalPricingRecords: pricingRecords.length,
      exactMatches,
      readyCount,
      upToDateCount,
      manualReviewCount,
      unmatchedCount: unmatchedBcCount,
      unmatchedPricingCount,
      missingSizeCount,
      ambiguousCount,
    },
  };
}
