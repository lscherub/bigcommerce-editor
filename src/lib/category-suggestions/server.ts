import "server-only";

import { prisma } from "@/lib/db";
import { listCategoriesPage } from "@/lib/bigcommerce/catalog";
import { resolveStarterRules } from "./default-rules";
import {
  DEFAULT_SUGGESTION_SETTINGS,
  type CategoryRecord,
  type FeedbackAggregate,
  type MatchMode,
  type SearchField,
  type SuggestionEngineSettings,
  type SuggestionRule,
} from "./types";

const SETTINGS_KEY = "category_suggestion_settings";

export async function getSuggestionSettings(): Promise<SuggestionEngineSettings> {
  const row = await prisma.appSetting.findUnique({
    where: { key: SETTINGS_KEY },
  });
  const stored =
    row?.valueJson && typeof row.valueJson === "object"
      ? (row.valueJson as Partial<SuggestionEngineSettings>)
      : {};

  return {
    includeParentCategories:
      stored.includeParentCategories ??
      DEFAULT_SUGGESTION_SETTINGS.includeParentCategories,
    feedbackLearningEnabled:
      stored.feedbackLearningEnabled ??
      DEFAULT_SUGGESTION_SETTINGS.feedbackLearningEnabled,
    autoSeededRules:
      stored.autoSeededRules ?? DEFAULT_SUGGESTION_SETTINGS.autoSeededRules,
  };
}

export async function saveSuggestionSettings(
  patch: Partial<SuggestionEngineSettings>
): Promise<SuggestionEngineSettings> {
  const current = await getSuggestionSettings();
  const next: SuggestionEngineSettings = {
    ...current,
    ...patch,
  };
  await prisma.appSetting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, valueJson: next as unknown as object },
    update: { valueJson: next as unknown as object },
  });
  return next;
}

export async function ensureCategoriesLoaded(): Promise<CategoryRecord[]> {
  const cached = await prisma.categoryCache.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });

  if (cached.length > 0) {
    return cached;
  }

  const allCategories = [];
  let page = 1;
  while (true) {
    const res = await listCategoriesPage(page, 250);
    allCategories.push(...res.data);
    const totalPages = res.meta?.pagination?.total_pages ?? 1;
    if (page >= totalPages || res.data.length === 0) break;
    page++;
  }

  for (const cat of allCategories) {
    await prisma.categoryCache.upsert({
      where: { bcCategoryId: cat.id },
      create: {
        bcCategoryId: cat.id,
        parentId: cat.parent_id ?? 0,
        name: cat.name,
        isVisible: cat.is_visible ?? true,
        sortOrder: cat.sort_order ?? 0,
        treeDepth: 0,
        customUrl: cat.custom_url?.url ?? "",
        lastSyncedAt: new Date(),
      },
      update: {
        parentId: cat.parent_id ?? 0,
        name: cat.name,
        isVisible: cat.is_visible ?? true,
        sortOrder: cat.sort_order ?? 0,
        customUrl: cat.custom_url?.url ?? "",
        lastSyncedAt: new Date(),
      },
    });
  }

  return prisma.categoryCache.findMany({
    orderBy: [{ parentId: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
  });
}

export async function seedStarterRulesIfNeeded(
  categories: CategoryRecord[],
  force = false
): Promise<number> {
  const settings = await getSuggestionSettings();
  const existingCount = await prisma.categorySuggestionRule.count();

  if (!force && (existingCount > 0 || settings.autoSeededRules)) {
    return 0;
  }

  const existingNames = new Set(
    (
      await prisma.categorySuggestionRule.findMany({
        select: { name: true },
      })
    ).map((r) => r.name.toLowerCase())
  );

  const templates = resolveStarterRules(categories).filter(
    (t) => !existingNames.has(t.name.toLowerCase())
  );

  if (templates.length > 0) {
    await prisma.categorySuggestionRule.createMany({
      data: templates,
    });
  }

  if (!settings.autoSeededRules) {
    await saveSuggestionSettings({ autoSeededRules: true });
  }

  return templates.length;
}

export async function listAllRules(): Promise<SuggestionRule[]> {
  const rows = await prisma.categorySuggestionRule.findMany({
    orderBy: [{ priority: "desc" }, { name: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    keywords: r.keywords,
    negativeKeywords: r.negativeKeywords,
    searchFields: r.searchFields as SearchField[],
    categoryIds: r.categoryIds,
    matchMode: (r.matchMode as MatchMode) || "ANY",
    priority: r.priority,
    enabled: r.enabled,
    notes: r.notes,
  }));
}

export async function getFeedbackAggregates(): Promise<FeedbackAggregate[]> {
  const grouped = await prisma.categorySuggestionFeedback.groupBy({
    by: ["categoryId", "ruleId", "action"],
    _count: { _all: true },
  });

  const map = new Map<string, FeedbackAggregate>();
  for (const row of grouped) {
    const key = `${row.ruleId ?? "*"}:${row.categoryId}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        categoryId: row.categoryId,
        ruleId: row.ruleId,
        acceptedCount: 0,
        rejectedCount: 0,
        manualAddCount: 0,
        manualRemoveCount: 0,
      };
      map.set(key, entry);
    }
    if (row.action === "ACCEPTED") entry.acceptedCount += row._count._all;
    else if (row.action === "REJECTED") entry.rejectedCount += row._count._all;
    else if (row.action === "MANUAL_ADD") entry.manualAddCount += row._count._all;
    else if (row.action === "MANUAL_REMOVE")
      entry.manualRemoveCount += row._count._all;
  }

  return Array.from(map.values());
}
