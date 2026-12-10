import type { CategoryRecord, MatchMode, SearchField } from "./types";

export interface StarterRuleTemplate {
  name: string;
  keywords: string[];
  negativeKeywords: string[];
  searchFields: SearchField[];
  categoryNames: string[];
  matchMode: MatchMode;
  priority: number;
  notes: string;
}

export const STARTER_RULE_TEMPLATES: StarterRuleTemplate[] = [
  {
    name: "Vitamin B12",
    keywords: [
      "Vitamin B12",
      "Methylcobalamin",
      "Methyl B12",
      "Cyanocobalamin",
      "Adenosylcobalamin",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Vitamin A-Z"],
    matchMode: "ANY",
    priority: 15,
    notes: "Matches Vitamin B12 and common cobalamin forms.",
  },
  {
    name: "Digestive Health",
    keywords: [
      "Digestive Health",
      "Digestion",
      "Bowel Health",
      "Digestive Regularity",
      "Gut Health",
      "Intestinal Health",
      "Probiotic",
      "Digestive Enzymes",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: [
      "Vitamins & Supplements",
      "Liver, Kidney & Digestion",
      "Organ & Systems Support",
    ],
    matchMode: "ANY",
    priority: 12,
    notes: "Matches digestive, gut, and bowel support formulations.",
  },
  {
    name: "Immune Support",
    keywords: [
      "Immune Support",
      "Immune Health",
      "Immunity",
      "Immune Function",
      "Vitamin C",
      "Elderberry",
      "Zinc",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Antioxidants & Immune"],
    matchMode: "ANY",
    priority: 12,
    notes: "Matches immune function and antioxidant support products.",
  },
  {
    name: "Protein Products",
    keywords: [
      "Protein Powder",
      "Whey Protein",
      "Plant Protein",
      "Protein Blend",
      "Meal Replacement",
      "Vegan Protein",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: [
      "Vitamins & Supplements",
      "Proteins & Meal Replacements",
      "Sport & Amino Acids",
    ],
    matchMode: "ANY",
    priority: 14,
    notes: "Matches protein powders and meal replacement shakes.",
  },
  {
    name: "Stress, Sleep & Energy",
    keywords: [
      "Sleep Support",
      "Stress Relief",
      "Energy Metabolism",
      "Melatonin",
      "Ashwagandha",
      "L-Theanine",
      "Adrenal Support",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Stress, Sleep & Energy"],
    matchMode: "ANY",
    priority: 12,
    notes: "Matches sleep, stress, adaptogen, and energy metabolism products.",
  },
  {
    name: "Omega & Essential Oils",
    keywords: [
      "Omega-3",
      "Omega 3",
      "Fish Oil",
      "Krill Oil",
      "Flaxseed Oil",
      "EPA",
      "DHA",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Omega & Oils"],
    matchMode: "ANY",
    priority: 14,
    notes: "Matches omega fatty acids and essential oil supplements.",
  },
  {
    name: "Heart & Cardiovascular Health",
    keywords: [
      "Heart Health",
      "Cardiovascular",
      "CoQ10",
      "Coenzyme Q10",
      "Ubiquinol",
      "Blood Pressure",
      "Cholesterol",
    ],
    negativeKeywords: [],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Heart Health"],
    matchMode: "ANY",
    priority: 12,
    notes: "Matches cardiovascular and CoQ10 formulas.",
  },
  {
    name: "Hair, Skin & Nails",
    keywords: [
      "Hair Skin Nails",
      "Hair, Skin & Nails",
      "Collagen",
      "Biotin",
      "Keratin",
    ],
    negativeKeywords: ["Shampoo", "Conditioner"],
    searchFields: ["name", "description"],
    categoryNames: ["Vitamins & Supplements", "Hair, Skin & Nails"],
    matchMode: "ANY",
    priority: 12,
    notes: "Matches ingestible beauty, collagen, and biotin supplements.",
  },
];

/**
 * Resolves starter rule templates against actual BigCommerce categories
 * from CategoryCache so no fake or duplicate category IDs are ever created.
 */
export function resolveStarterRules(categories: CategoryRecord[]) {
  const byLowerName = new Map<string, number>();
  for (const cat of categories) {
    byLowerName.set(cat.name.trim().toLowerCase(), cat.bcCategoryId);
  }

  return STARTER_RULE_TEMPLATES.map((tpl) => {
    const categoryIds = tpl.categoryNames
      .map((name) => byLowerName.get(name.trim().toLowerCase()))
      .filter((id): id is number => typeof id === "number");

    return {
      name: tpl.name,
      keywords: tpl.keywords,
      negativeKeywords: tpl.negativeKeywords,
      searchFields: tpl.searchFields,
      categoryIds,
      matchMode: tpl.matchMode,
      priority: tpl.priority,
      enabled: true,
      notes: tpl.notes,
    };
  }).filter((r) => r.categoryIds.length > 0);
}
