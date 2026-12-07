import type { PricingAppRecord } from "./client";

export type SizeMatchStatus =
  | "READY_TO_UPDATE"
  | "UP_TO_DATE"
  | "MANUAL_REVIEW"
  | "MISSING_SIZE"
  | "UNMATCHED_SKU"
  | "AMBIGUOUS_MATCH";

export interface BcProductSummaryForSize {
  bcProductId: number;
  sku: string;
  name: string;
}

export interface SizeMatchEvaluation {
  bcProductId: number | null;
  sku: string;
  pricingProductName: string;
  currentBcName: string;
  sizeDesc: string;
  proposedName: string;
  matchStatus: SizeMatchStatus;
  reviewDecision: "PENDING" | "APPROVED" | "REJECTED";
  reason?: string;
}

const SIZE_UNIT_REGEX =
  /(?:^|[\s(])(\d+(?:\.\d+)?)\s*(fl\.?\s*oz\.?|oz|lbs?|kg|mcg|mg|g|ml|l|capsules?|caps?|tablets?|tabs?|softgels?|sg|servings?|serv|packets?|pkts?|packs?|ct|count|bars?|chews?|gummies?|scoops?|sticks?|sachets?|vials?|drops?)\b\)?/gi;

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

    // Trim leading whitespace from rawMatch for clean replacement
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

export function evaluateProductSizeMatch(
  bcProduct: BcProductSummaryForSize,
  pricingRecord: PricingAppRecord
): SizeMatchEvaluation {
  const sizeDesc = pricingRecord.sizeDesc.trim();
  const currentName = bcProduct.name.trim();

  // Treat empty string and sentinel "NULL"/"null" as blank sizeDesc
  if (!sizeDesc || sizeDesc.toLowerCase() === "null") {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc: "",
      proposedName: currentName,
      matchStatus: "MISSING_SIZE",
      reviewDecision: "PENDING",
      reason: "Pricing App Size Desc is blank.",
    };
  }

  const normalizedTarget = normalizeSizeExpression(sizeDesc);
  const detected = detectSizesInName(currentName);

  // Check if any detected size in the name matches the normalized target size
  const exactDetectedMatch = detected.find(
    (d) => d.normalized === normalizedTarget
  );
  if (exactDetectedMatch) {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc,
      proposedName: currentName,
      matchStatus: "UP_TO_DATE",
      reviewDecision: "PENDING",
      reason: `Existing size "${exactDetectedMatch.rawMatch}" matches "${sizeDesc}".`,
    };
  }

  // Also check if the exact Size Desc (e.g. non-standard unit like "24 Count Box")
  // already appears as a whole token at the end or in parentheses
  const escapedSize = sizeDesc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const exactTokenRegex = new RegExp(
    `(?:^|[\\s(])${escapedSize}(?:$|[\\s)])`,
    "i"
  );
  if (exactTokenRegex.test(currentName)) {
    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc,
      proposedName: currentName,
      matchStatus: "UP_TO_DATE",
      reviewDecision: "PENDING",
      reason: `Product name already contains "${sizeDesc}".`,
    };
  }

  // Rule C: Existing size detected in name, but differs from Pricing App Size Desc -> Manual Review
  if (detected.length > 0) {
    const lastDetected = detected[detected.length - 1];
    // Propose replacing the last detected size (or wrapped in parentheses if original was)
    const wasParen =
      lastDetected.rawMatch.startsWith("(") &&
      lastDetected.rawMatch.endsWith(")");
    const replacement = wasParen ? `(${sizeDesc})` : sizeDesc;
    const proposedName = (
      currentName.slice(0, lastDetected.startIndex) +
      replacement +
      currentName.slice(lastDetected.endIndex)
    )
      .replace(/\s+/g, " ")
      .trim();

    return {
      bcProductId: bcProduct.bcProductId,
      sku: bcProduct.sku,
      pricingProductName: pricingRecord.name,
      currentBcName: currentName,
      sizeDesc,
      proposedName,
      matchStatus: "MANUAL_REVIEW",
      reviewDecision: "PENDING",
      reason: `Detected existing size "${lastDetected.rawMatch}" which differs from "${sizeDesc}".`,
    };
  }

  // Rule A: No existing size detected -> append Size Desc
  return {
    bcProductId: bcProduct.bcProductId,
    sku: bcProduct.sku,
    pricingProductName: pricingRecord.name,
    currentBcName: currentName,
    sizeDesc,
    proposedName: `${currentName} ${sizeDesc}`.trim(),
    matchStatus: "READY_TO_UPDATE",
    reviewDecision: "PENDING",
  };
}

export function matchPricingCatalogToBigCommerce(
  pricingRecords: PricingAppRecord[],
  bcProducts: BcProductSummaryForSize[]
): {
  items: SizeMatchEvaluation[];
  stats: {
    totalPricingRecords: number;
    exactMatches: number;
    readyCount: number;
    upToDateCount: number;
    manualReviewCount: number;
    unmatchedCount: number;
    missingSizeCount: number;
    ambiguousCount: number;
  };
} {
  // Index BigCommerce products by exact SKU string (preserving leading zeros)
  const bcBySku = new Map<string, BcProductSummaryForSize[]>();
  for (const p of bcProducts) {
    const sku = p.sku.trim();
    if (!sku) continue;
    const list = bcBySku.get(sku) ?? [];
    list.push(p);
    bcBySku.set(sku, list);
  }

  // Group Pricing App records by exact SKU string to detect duplicates/ambiguity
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
  let unmatchedCount = 0;
  let missingSizeCount = 0;
  let ambiguousCount = 0;

  for (const [sku, pList] of pricingBySku.entries()) {
    const bcList = bcBySku.get(sku) ?? [];

    if (bcList.length === 0) {
      unmatchedCount++;
      items.push({
        bcProductId: null,
        sku,
        pricingProductName: pList[0].name,
        currentBcName: "",
        sizeDesc: pList[0].sizeDesc,
        proposedName: "",
        matchStatus: "UNMATCHED_SKU",
        reviewDecision: "PENDING",
        reason: "No BigCommerce product with this exact SKU.",
      });
      continue;
    }

    // Check for duplicate SKUs in Pricing App (with conflicting sizes) or BigCommerce
    const distinctSizes = new Set(
      pList.map((r) => r.sizeDesc.trim()).filter(Boolean)
    );
    if (bcList.length > 1 || distinctSizes.size > 1) {
      ambiguousCount++;
      items.push({
        bcProductId: bcList[0].bcProductId,
        sku,
        pricingProductName: pList[0].name,
        currentBcName: bcList.map((b) => `#${b.bcProductId}: ${b.name}`).join(" | "),
        sizeDesc: Array.from(distinctSizes).join(" / "),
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
    const evalResult = evaluateProductSizeMatch(bcList[0], pList[0]);
    items.push(evalResult);

    if (evalResult.matchStatus === "READY_TO_UPDATE") readyCount++;
    else if (evalResult.matchStatus === "UP_TO_DATE") upToDateCount++;
    else if (evalResult.matchStatus === "MANUAL_REVIEW") manualReviewCount++;
    else if (evalResult.matchStatus === "MISSING_SIZE") missingSizeCount++;
  }

  return {
    items,
    stats: {
      totalPricingRecords: pricingRecords.length,
      exactMatches,
      readyCount,
      upToDateCount,
      manualReviewCount,
      unmatchedCount,
      missingSizeCount,
      ambiguousCount,
    },
  };
}
