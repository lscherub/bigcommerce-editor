import type {
  CategoryRecord,
  CategorySuggestion,
  ConfidenceLevel,
  FeedbackAggregate,
  MatchedRuleDetail,
  ProductInput,
  ProductSuggestionResult,
  SearchField,
  SuggestionEngineSettings,
  SuggestionRule,
} from "./types";

const FIELD_SCORE_WEIGHTS: Record<
  SearchField,
  { keyword: number; phrase: number }
> = {
  name: { keyword: 22, phrase: 30 },
  description: { keyword: 10, phrase: 14 },
  brandName: { keyword: 8, phrase: 10 },
  sku: { keyword: 8, phrase: 10 },
};

const STOP_WORDS = new Set([
  "and",
  "or",
  "the",
  "for",
  "with",
  "of",
  "in",
  "to",
  "a",
  "an",
  "mg",
  "mcg",
  "iu",
  "ml",
  "g",
  "oz",
  "capsules",
  "capsule",
  "veggie",
  "vcaps",
  "tablets",
  "tablet",
  "softgels",
  "softgel",
  "lozenges",
  "lozenge",
  "powder",
  "liquid",
  "drops",
  "count",
  "ct",
  "support",
  "health",
  "formula",
  "complex",
  "advanced",
  "plus",
  "extra",
  "strength",
  "daily",
  "natural",
]);

/**
 * Strips HTML tags/entities and normalizes text for deterministic,
 * case-insensitive boundary-aware matching without altering source data.
 */
export function normalizeText(input: string | null | undefined): string {
  if (!input) return "";
  const withoutHtml = input
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " and ")
    .replace(/&[a-z0-9#]+;/gi, " ");

  return withoutHtml
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\-'\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether a normalized keyword or multi-word phrase appears in
 * normalized text on token/word boundaries (preventing partial-word false positives
 * such as "iron" matching "environment" or "b1" matching "b12").
 */
export function matchesBoundaryTerm(
  normalizedText: string,
  rawTerm: string
): boolean {
  const term = normalizeText(rawTerm);
  if (!term) return false;
  // Also allow matching when hyphenated in text vs space in term (e.g. "b-12" vs "b 12")
  const flexiblePattern = escapeRegex(term).replace(/\s+/g, "[\\s-]+");
  const regex = new RegExp(
    `(?:^|[^a-z0-9])${flexiblePattern}(?:$|[^a-z0-9])`,
    "i"
  );
  return regex.test(normalizedText);
}

function isMultiWordTerm(rawTerm: string): boolean {
  return normalizeText(rawTerm).includes(" ");
}

function getConfidenceLevel(score: number): ConfidenceLevel {
  if (score >= 45) return "High";
  if (score >= 25) return "Medium";
  return "Low";
}

export function buildCategoryPathMap(
  categories: CategoryRecord[]
): Map<number, { category: CategoryRecord; path: string }> {
  const byId = new Map<number, CategoryRecord>();
  for (const cat of categories) {
    byId.set(cat.bcCategoryId, cat);
  }

  const pathCache = new Map<number, { category: CategoryRecord; path: string }>();

  const computePath = (id: number, visited = new Set<number>()): string => {
    const cat = byId.get(id);
    if (!cat) return `#${id}`;
    if (!cat.parentId || !byId.has(cat.parentId) || visited.has(id)) {
      return cat.name;
    }
    visited.add(id);
    return `${computePath(cat.parentId, visited)} > ${cat.name}`;
  };

  for (const cat of categories) {
    pathCache.set(cat.bcCategoryId, {
      category: cat,
      path: computePath(cat.bcCategoryId),
    });
  }

  return pathCache;
}

/**
 * Computes a bounded, reversible relevance adjustment from historical user feedback.
 * Requires at least 2 recorded decisions so a single decision never acts as a universal rule.
 */
function computeFeedbackAdjustment(
  categoryId: number,
  ruleId: string,
  feedbackMap: Map<string, FeedbackAggregate>
): number {
  const ruleKey = `${ruleId}:${categoryId}`;
  const agg = feedbackMap.get(ruleKey) ?? feedbackMap.get(`*:${categoryId}`);
  if (!agg) return 0;

  const totalSignals =
    agg.acceptedCount +
    agg.rejectedCount +
    agg.manualAddCount +
    agg.manualRemoveCount;

  if (totalSignals < 2) return 0;

  const positive = agg.acceptedCount + agg.manualAddCount * 0.5;
  const negative = agg.rejectedCount + agg.manualRemoveCount * 0.5;
  const netRatio = (positive - negative) / Math.max(1, positive + negative);

  // Clamp adjustment to [-18, +18] so manually configured rules stay primary
  return Math.round(Math.max(-18, Math.min(18, netRatio * 18)));
}

export function buildFeedbackLookup(
  aggregates: FeedbackAggregate[]
): Map<string, FeedbackAggregate> {
  const map = new Map<string, FeedbackAggregate>();
  for (const agg of aggregates) {
    const key = `${agg.ruleId ?? "*"}:${agg.categoryId}`;
    map.set(key, agg);
  }
  return map;
}

export function suggestCategoriesForProduct(
  product: ProductInput,
  rules: SuggestionRule[],
  categories: CategoryRecord[],
  options?: {
    feedbackAggregates?: FeedbackAggregate[];
    settings?: Partial<SuggestionEngineSettings>;
  }
): ProductSuggestionResult {
  const settings: SuggestionEngineSettings = {
    includeParentCategories: options?.settings?.includeParentCategories ?? false,
    feedbackLearningEnabled: options?.settings?.feedbackLearningEnabled ?? true,
    autoSeededRules: options?.settings?.autoSeededRules ?? false,
  };

  const categoryMap = buildCategoryPathMap(categories);
  const existingSet = new Set(product.categoryIds ?? []);
  const feedbackMap = buildFeedbackLookup(options?.feedbackAggregates ?? []);

  const normalizedFields: Record<SearchField, string> = {
    name: normalizeText(product.name),
    brandName: normalizeText(product.brandName),
    description: normalizeText(product.description),
    sku: normalizeText(product.sku),
  };

  interface CategoryAccumulator {
    categoryId: number;
    score: number;
    reasons: Set<string>;
    matchedRules: MatchedRuleDetail[];
    isParentInferred: boolean;
  }

  const accumulators = new Map<number, CategoryAccumulator>();

  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!rule.keywords.length || !rule.categoryIds.length) continue;

    const activeFields: SearchField[] =
      rule.searchFields.length > 0 ? rule.searchFields : ["name", "description"];

    // Check negative keywords first across active fields
    const hasNegativeMatch = rule.negativeKeywords.some((neg) =>
      activeFields.some((field) =>
        matchesBoundaryTerm(normalizedFields[field], neg)
      )
    );
    if (hasNegativeMatch) continue;

    const matchedKeywords = new Set<string>();
    const matchedFields = new Set<SearchField>();
    let ruleMatchScore = 0;

    if (rule.matchMode === "ALL") {
      const allMatched = rule.keywords.every((kw) => {
        const fieldsHit = activeFields.filter((field) =>
          matchesBoundaryTerm(normalizedFields[field], kw)
        );
        if (fieldsHit.length > 0) {
          matchedKeywords.add(kw);
          for (const f of fieldsHit) matchedFields.add(f);
          return true;
        }
        return false;
      });

      if (!allMatched) continue;

      for (const kw of matchedKeywords) {
        const isPhrase = isMultiWordTerm(kw);
        let bestFieldScore = 0;
        for (const field of activeFields) {
          if (matchesBoundaryTerm(normalizedFields[field], kw)) {
            const weight = isPhrase
              ? FIELD_SCORE_WEIGHTS[field].phrase
              : FIELD_SCORE_WEIGHTS[field].keyword;
            if (weight > bestFieldScore) bestFieldScore = weight;
          }
        }
        ruleMatchScore += bestFieldScore;
      }
      // Bonus for satisfying ALL keywords
      ruleMatchScore += 8;
    } else {
      // ANY or PHRASE mode
      for (const kw of rule.keywords) {
        if (rule.matchMode === "PHRASE" && !isMultiWordTerm(kw)) {
          // Exact phrase mode still matches single-token keywords on boundaries
        }
        let bestFieldScore = 0;
        for (const field of activeFields) {
          if (matchesBoundaryTerm(normalizedFields[field], kw)) {
            matchedKeywords.add(kw);
            matchedFields.add(field);
            const isPhrase =
              rule.matchMode === "PHRASE" || isMultiWordTerm(kw);
            const weight = isPhrase
              ? FIELD_SCORE_WEIGHTS[field].phrase
              : FIELD_SCORE_WEIGHTS[field].keyword;
            if (weight > bestFieldScore) bestFieldScore = weight;
          }
        }
        if (bestFieldScore > 0) {
          // First matched keyword gets full weight; extra keywords add a diminishing bonus
          ruleMatchScore +=
            ruleMatchScore === 0
              ? bestFieldScore
              : Math.round(bestFieldScore * 0.35);
        }
      }

      if (matchedKeywords.size === 0) continue;
    }

    // Add priority bonus (default priority 10 => +5)
    const priorityBonus = Math.max(0, Math.min(25, Math.round(rule.priority * 0.5)));
    const baseScore = ruleMatchScore + priorityBonus;

    const kwList = Array.from(matchedKeywords);
    const fieldList = Array.from(matchedFields);
    const reasonText = `Rule "${rule.name}": matched ${kwList
      .slice(0, 3)
      .map((k) => `"${k}"`)
      .join(", ")} in ${fieldList.join(", ")}`;

    for (const catId of rule.categoryIds) {
      if (!categoryMap.has(catId)) continue;

      const feedbackAdj = settings.feedbackLearningEnabled
        ? computeFeedbackAdjustment(catId, rule.id, feedbackMap)
        : 0;

      const effectiveScore = Math.max(5, baseScore + feedbackAdj);

      const existing = accumulators.get(catId);
      const detail: MatchedRuleDetail = {
        ruleId: rule.id,
        ruleName: rule.name,
        matchedKeywords: kwList,
        matchedFields: fieldList,
        baseScore,
        feedbackAdjustment: feedbackAdj,
      };

      if (!existing) {
        accumulators.set(catId, {
          categoryId: catId,
          score: effectiveScore,
          reasons: new Set([reasonText]),
          matchedRules: [detail],
          isParentInferred: false,
        });
      } else {
        // Multiple independent rules increase relevance with diminishing bonus
        existing.score = Math.min(
          100,
          Math.max(existing.score, effectiveScore) +
            Math.round(Math.min(existing.score, effectiveScore) * 0.3)
        );
        existing.reasons.add(reasonText);
        existing.matchedRules.push(detail);
        existing.isParentInferred = false;
      }
    }
  }

  // Optional parent category propagation (excluding "Shop All")
  if (settings.includeParentCategories) {
    const directIds = Array.from(accumulators.keys());
    for (const catId of directIds) {
      const childAcc = accumulators.get(catId)!;
      let curr = categoryMap.get(catId)?.category;
      while (curr && curr.parentId) {
        const parentEntry = categoryMap.get(curr.parentId);
        if (!parentEntry) break;
        const parentNameLower = parentEntry.category.name.toLowerCase();
        if (parentNameLower === "shop all") break;

        if (!accumulators.has(parentEntry.category.bcCategoryId)) {
          accumulators.set(parentEntry.category.bcCategoryId, {
            categoryId: parentEntry.category.bcCategoryId,
            score: Math.max(15, Math.round(childAcc.score * 0.7)),
            reasons: new Set([
              `Parent of suggested category "${categoryMap.get(catId)?.category.name ?? catId}"`,
            ]),
            matchedRules: [],
            isParentInferred: true,
          });
        }
        curr = parentEntry.category;
      }
    }
  }

  const suggestions: CategorySuggestion[] = Array.from(accumulators.values())
    .map((acc) => {
      const info = categoryMap.get(acc.categoryId)!;
      const clampedScore = Math.min(100, Math.max(0, Math.round(acc.score)));
      return {
        categoryId: acc.categoryId,
        categoryName: info.category.name,
        categoryPath: info.path,
        score: clampedScore,
        confidence: getConfidenceLevel(clampedScore),
        reasons: Array.from(acc.reasons),
        matchedRules: acc.matchedRules,
        isAlreadyAssigned: existingSet.has(acc.categoryId),
        isParentInferred: acc.isParentInferred,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.categoryName.localeCompare(b.categoryName);
    });

  return {
    bcProductId: product.bcProductId,
    productName: product.name,
    brandName: product.brandName ?? "",
    existingCategoryIds: Array.from(existingSet),
    suggestions,
    needsManualReview: suggestions.length === 0,
  };
}

/**
 * Extracts meaningful candidate keywords from a product name/brand when the user
 * wants to turn a manual category assignment into a reusable rule.
 */
export function extractCandidateKeywords(
  productName: string,
  brandName?: string | null
): string[] {
  const normalizedName = normalizeText(productName);
  const normalizedBrand = normalizeText(brandName);
  const brandTokens = new Set(
    normalizedBrand ? normalizedBrand.split(" ").filter(Boolean) : []
  );

  const tokens = normalizedName
    .split(" ")
    .filter(
      (t) =>
        t.length >= 2 &&
        !STOP_WORDS.has(t) &&
        !brandTokens.has(t) &&
        !/^\d+$/.test(t)
    );

  return Array.from(new Set(tokens)).slice(0, 6);
}
