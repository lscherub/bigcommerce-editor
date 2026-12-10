export type MatchMode = "ANY" | "ALL" | "PHRASE";

export type SearchField = "name" | "brandName" | "description" | "sku";

export type FeedbackAction =
  | "ACCEPTED"
  | "REJECTED"
  | "MANUAL_ADD"
  | "MANUAL_REMOVE";

export type ConfidenceLevel = "High" | "Medium" | "Low";

export interface CategoryRecord {
  bcCategoryId: number;
  parentId: number;
  name: string;
  isVisible?: boolean;
  sortOrder?: number;
}

export interface SuggestionRule {
  id: string;
  name: string;
  keywords: string[];
  negativeKeywords: string[];
  searchFields: SearchField[];
  categoryIds: number[];
  matchMode: MatchMode;
  priority: number;
  enabled: boolean;
  notes: string;
}

export interface ProductInput {
  bcProductId: number;
  name: string;
  brandName?: string | null;
  description?: string | null;
  sku?: string | null;
  categoryIds?: number[];
}

export interface FeedbackAggregate {
  categoryId: number;
  ruleId: string | null;
  acceptedCount: number;
  rejectedCount: number;
  manualAddCount: number;
  manualRemoveCount: number;
}

export interface SuggestionEngineSettings {
  includeParentCategories: boolean;
  feedbackLearningEnabled: boolean;
  autoSeededRules: boolean;
}

export const DEFAULT_SUGGESTION_SETTINGS: SuggestionEngineSettings = {
  includeParentCategories: false,
  feedbackLearningEnabled: true,
  autoSeededRules: false,
};

export interface MatchedRuleDetail {
  ruleId: string;
  ruleName: string;
  matchedKeywords: string[];
  matchedFields: SearchField[];
  baseScore: number;
  feedbackAdjustment: number;
}

export interface CategorySuggestion {
  categoryId: number;
  categoryName: string;
  categoryPath: string;
  score: number;
  confidence: ConfidenceLevel;
  reasons: string[];
  matchedRules: MatchedRuleDetail[];
  isAlreadyAssigned: boolean;
  isParentInferred: boolean;
}

export interface ProductSuggestionResult {
  bcProductId: number;
  productName: string;
  brandName: string;
  existingCategoryIds: number[];
  suggestions: CategorySuggestion[];
  needsManualReview: boolean;
}
