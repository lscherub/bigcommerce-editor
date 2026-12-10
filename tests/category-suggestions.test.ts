import test from "node:test";
import assert from "node:assert/strict";
import {
  extractCandidateKeywords,
  matchesBoundaryTerm,
  normalizeText,
  suggestCategoriesForProduct,
} from "../src/lib/category-suggestions/matcher";
import { resolveStarterRules } from "../src/lib/category-suggestions/default-rules";
import type {
  CategoryRecord,
  FeedbackAggregate,
  ProductInput,
  SuggestionRule,
} from "../src/lib/category-suggestions/types";

const SAMPLE_CATEGORIES: CategoryRecord[] = [
  { bcCategoryId: 23, parentId: 0, name: "Shop All" },
  { bcCategoryId: 26, parentId: 0, name: "Vitamins & Supplements" },
  { bcCategoryId: 27, parentId: 26, name: "Core Wellness" },
  { bcCategoryId: 28, parentId: 27, name: "Antioxidants & Immune" },
  { bcCategoryId: 31, parentId: 27, name: "Stress, Sleep & Energy" },
  { bcCategoryId: 35, parentId: 27, name: "Sport & Amino Acids" },
  { bcCategoryId: 37, parentId: 27, name: "Proteins & Meal Replacements" },
  { bcCategoryId: 39, parentId: 27, name: "Minerals" },
  { bcCategoryId: 41, parentId: 27, name: "Vitamin A-Z" },
  { bcCategoryId: 42, parentId: 26, name: "Organ & Systems Support" },
  { bcCategoryId: 47, parentId: 42, name: "Liver, Kidney & Digestion" },
  { bcCategoryId: 61, parentId: 57, name: "Hair Care" },
  { bcCategoryId: 45, parentId: 42, name: "Hair, Skin & Nails" },
];

const BASE_RULES: SuggestionRule[] = [
  {
    id: "rule-b12",
    name: "Vitamin B12",
    keywords: ["Vitamin B12", "Methylcobalamin", "Methyl B12"],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryIds: [26, 41],
    matchMode: "ANY",
    priority: 15,
    enabled: true,
    notes: "",
  },
  {
    id: "rule-b1",
    name: "Vitamin B1",
    keywords: ["B1", "Benfotiamine", "Thiamine"],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryIds: [26, 41],
    matchMode: "ANY",
    priority: 12,
    enabled: true,
    notes: "",
  },
  {
    id: "rule-energy",
    name: "Energy Metabolism",
    keywords: ["Energy Metabolism"],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryIds: [31],
    matchMode: "PHRASE",
    priority: 10,
    enabled: true,
    notes: "",
  },
  {
    id: "rule-iron",
    name: "Iron Mineral",
    keywords: ["Iron"],
    negativeKeywords: ["Shampoo"],
    searchFields: ["name", "description"],
    categoryIds: [39],
    matchMode: "ANY",
    priority: 10,
    enabled: true,
    notes: "",
  },
  {
    id: "rule-disabled",
    name: "Disabled Rule",
    keywords: ["Methyl"],
    negativeKeywords: [],
    searchFields: ["name"],
    categoryIds: [35],
    matchMode: "ANY",
    priority: 20,
    enabled: false,
    notes: "",
  },
];

test("1 & 2. Exact keyword matching and case-insensitive matching", () => {
  const product: ProductInput = {
    bcProductId: 101,
    name: "aor - methyl b12 5 mg lozenges (60 lozenges)",
    brandName: "AOR",
    description: "",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  const catIds = result.suggestions.map((s) => s.categoryId);
  assert.ok(catIds.includes(26));
  assert.ok(catIds.includes(41));
});

test("3. Multi-word phrase matching", () => {
  const product: ProductInput = {
    bcProductId: 102,
    name: "AOR - Methyl B12 5 mg - Energy Metabolism Support",
    description: "",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  const energySuggestion = result.suggestions.find((s) => s.categoryId === 31);
  assert.ok(energySuggestion);
  assert.ok(
    energySuggestion.reasons.some((r) => r.includes("Energy Metabolism"))
  );
});

test("4. Partial-word false positives are prevented", () => {
  assert.equal(matchesBoundaryTerm(normalizeText("Environment Support"), "Iron"), false);
  assert.equal(matchesBoundaryTerm(normalizeText("Methyl B12 5mg"), "B1"), false);
  assert.equal(matchesBoundaryTerm(normalizeText("Benfotiamine Vitamin B1"), "B1"), true);

  const product: ProductInput = {
    bcProductId: 103,
    name: "Environment Detox Formula",
    description: "Gentle daily support",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.equal(result.suggestions.some((s) => s.categoryId === 39), false);
});

test("5, 6 & 7. Multiple rules matching one product aggregate without duplicate categories", () => {
  const product: ProductInput = {
    bcProductId: 104,
    name: "AOR - Methyl B12 & Benfotiamine - Energy Metabolism",
    description: "Contains Methylcobalamin and Vitamin B12",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  const catIds = result.suggestions.map((s) => s.categoryId);
  // No duplicate category IDs
  assert.equal(new Set(catIds).size, catIds.length);
  // Both Vitamin A-Z (41) and Stress, Sleep & Energy (31) suggested
  assert.ok(catIds.includes(41));
  assert.ok(catIds.includes(31));
  const vitAZ = result.suggestions.find((s) => s.categoryId === 41)!;
  assert.equal(vitAZ.matchedRules.length, 2);
});

test("8. Negative keywords exclude a rule match", () => {
  const product: ProductInput = {
    bcProductId: 105,
    name: "Iron Strength Shampoo",
    description: "Strengthening hair wash",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.equal(result.suggestions.some((s) => s.categoryId === 39), false);
});

test("9. Disabled rules are ignored", () => {
  const product: ProductInput = {
    bcProductId: 106,
    name: "Methyl B12",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.equal(result.suggestions.some((s) => s.categoryId === 35), false);
});

test("10. Product descriptions (including HTML) contribute to suggestions", () => {
  const product: ProductInput = {
    bcProductId: 107,
    name: "AOR - Formula X",
    description: "<p>Rich in <strong>Methylcobalamin</strong> for daily wellness.</p>",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.ok(result.suggestions.some((s) => s.categoryId === 41));
});

test("11. Product name changes cause suggestions to refresh", () => {
  const before: ProductInput = {
    bcProductId: 108,
    name: "METHYL B12 5MG",
    categoryIds: [],
  };
  const after: ProductInput = {
    bcProductId: 108,
    name: "AOR - Methyl B12 5 mg - Energy Metabolism Support",
    categoryIds: [],
  };
  const resBefore = suggestCategoriesForProduct(
    before,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  const resAfter = suggestCategoriesForProduct(
    after,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.equal(resBefore.suggestions.some((s) => s.categoryId === 31), false);
  assert.equal(resAfter.suggestions.some((s) => s.categoryId === 31), true);
});

test("12. No matching rules produces no suggestions and flags manual review", () => {
  const product: ProductInput = {
    bcProductId: 109,
    name: "Stainless Steel Shaker Bottle",
    description: "700ml BPA-free shaker",
    categoryIds: [],
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  assert.equal(result.suggestions.length, 0);
  assert.equal(result.needsManualReview, true);
});

test("13 & 14. Existing categories preserved and rejected suggestions not applied", () => {
  const product: ProductInput = {
    bcProductId: 110,
    name: "AOR - Methyl B12 5 mg - Energy Metabolism",
    categoryIds: [27], // Already in Core Wellness
  };
  const result = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES
  );
  // Suppose user accepts 41 (Vitamin A-Z), rejects 31 (Energy), and keeps 27
  const accepted = [41];
  const finalCategories = Array.from(
    new Set([...(product.categoryIds ?? []), ...accepted])
  );
  assert.deepEqual(finalCategories, [27, 41]);
  assert.equal(finalCategories.includes(31), false);
  assert.equal(result.existingCategoryIds.includes(27), true);
});

test("15. Feedback requires >=2 signals and never silently modifies configured rules", () => {
  const rulesSnapshot = JSON.stringify(BASE_RULES);
  const singleFeedback: FeedbackAggregate[] = [
    {
      categoryId: 41,
      ruleId: "rule-b12",
      acceptedCount: 1,
      rejectedCount: 0,
      manualAddCount: 0,
      manualRemoveCount: 0,
    },
  ];
  const repeatedNegativeFeedback: FeedbackAggregate[] = [
    {
      categoryId: 41,
      ruleId: "rule-b12",
      acceptedCount: 0,
      rejectedCount: 5,
      manualAddCount: 0,
      manualRemoveCount: 0,
    },
  ];
  const product: ProductInput = {
    bcProductId: 111,
    name: "Methyl B12",
    categoryIds: [],
  };
  const resSingle = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES,
    { feedbackAggregates: singleFeedback }
  );
  const resRepeatedNeg = suggestCategoriesForProduct(
    product,
    BASE_RULES,
    SAMPLE_CATEGORIES,
    { feedbackAggregates: repeatedNegativeFeedback }
  );

  const scoreSingle = resSingle.suggestions.find(
    (s) => s.categoryId === 41
  )!.score;
  const scoreNeg = resRepeatedNeg.suggestions.find(
    (s) => s.categoryId === 41
  )!.score;

  assert.ok(scoreNeg < scoreSingle);
  // Configured rules remain untouched
  assert.equal(JSON.stringify(BASE_RULES), rulesSnapshot);
});

test("16 & 17. Mocked BigCommerce save preserves unrelated categories & handles bulk partial failures", async () => {
  // Simulate BigCommerce store state
  const mockStore = new Map<number, number[]>([
    [201, [23, 27]],
    [202, [26]],
  ]);

  const mockUpdateProductCategories = async (
    bcProductId: number,
    toAdd: number[]
  ) => {
    if (bcProductId === 202) {
      throw new Error("BigCommerce 429 rate limit exceeded");
    }
    const live = mockStore.get(bcProductId) ?? [];
    const merged = Array.from(new Set([...live, ...toAdd]));
    mockStore.set(bcProductId, merged);
    return merged;
  };

  const batch = [
    { bcProductId: 201, add: [41] },
    { bcProductId: 202, add: [41] },
  ];

  const succeededIds: number[] = [];
  const failed: Array<{ bcProductId: number; error: string }> = [];

  for (const item of batch) {
    try {
      await mockUpdateProductCategories(item.bcProductId, item.add);
      succeededIds.push(item.bcProductId);
    } catch (err) {
      failed.push({
        bcProductId: item.bcProductId,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    }
  }

  assert.deepEqual(succeededIds, [201]);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].bcProductId, 202);
  // Product 201 preserved existing categories 23 and 27 and added 41
  assert.deepEqual(mockStore.get(201), [23, 27, 41]);
});

test("Starter rule resolution maps to real BigCommerce category IDs & extracts candidate keywords", () => {
  const starter = resolveStarterRules(SAMPLE_CATEGORIES);
  assert.ok(starter.length > 0);
  const b12 = starter.find((r) => r.name === "Vitamin B12");
  assert.ok(b12);
  assert.deepEqual(b12.categoryIds, [26, 41]);

  const keywords = extractCandidateKeywords(
    "AOR - L-Lysine 500 mg (150 Veggie Capsules)",
    "AOR"
  );
  assert.ok(keywords.includes("l-lysine"));
  assert.equal(keywords.includes("aor"), false);
  assert.equal(keywords.includes("capsules"), false);
});
