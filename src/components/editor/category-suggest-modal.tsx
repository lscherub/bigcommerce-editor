"use client";

import * as React from "react";
import {
  X,
  Sparkles,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  BookmarkPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { extractCandidateKeywords } from "@/lib/category-suggestions/matcher";
import type {
  CategoryRecord,
  CategorySuggestion,
  ProductInput,
  ProductSuggestionResult,
} from "@/lib/category-suggestions/types";

interface SuggestSummary {
  totalAnalyzed: number;
  withSuggestions: number;
  withoutSuggestions: number;
  needsManualReview: number;
  totalSuggestedAssignments: number;
}

interface CategorySuggestModalProps {
  open: boolean;
  products: ProductInput[];
  onClose: () => void;
  onSaved: () => void;
}

interface ProductDraftState {
  existingIds: number[];
  keptExistingIds: Set<number>;
  acceptedSuggestedIds: Set<number>;
  manualAddedIds: Set<number>;
}

export function CategorySuggestModal({
  open,
  products,
  onClose,
  onSaved,
}: CategorySuggestModalProps) {
  const isBulk = products.length > 1;
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [categories, setCategories] = React.useState<CategoryRecord[]>([]);
  const [results, setResults] = React.useState<ProductSuggestionResult[]>([]);
  const [summary, setSummary] = React.useState<SuggestSummary | null>(null);
  const [drafts, setDrafts] = React.useState<Map<number, ProductDraftState>>(
    new Map()
  );

  // Manual add category picker per product
  const [addingForProductId, setAddingForProductId] = React.useState<
    number | null
  >(null);
  const [manualSearch, setManualSearch] = React.useState("");

  // "Create a rule from this decision?" prompt state
  const [rulePrompt, setRulePrompt] = React.useState<{
    productName: string;
    brandName: string;
    categoryId: number;
    categoryName: string;
    ruleName: string;
    keywordsText: string;
  } | null>(null);
  const [savingRule, setSavingRule] = React.useState(false);
  const [ruleCreatedMsg, setRuleCreatedMsg] = React.useState<string | null>(
    null
  );

  // Bulk confirmation & save state
  const [confirmBulkSave, setConfirmBulkSave] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [saveOutcome, setSaveOutcome] = React.useState<{
    succeededIds: number[];
    failed: Array<{ bcProductId: number; name: string; error: string }>;
  } | null>(null);

  const categoryPathMap = React.useMemo(() => {
    const byId = new Map<number, CategoryRecord>();
    for (const c of categories) byId.set(c.bcCategoryId, c);
    const getPath = (id: number, visited = new Set<number>()): string => {
      const c = byId.get(id);
      if (!c) return `#${id}`;
      if (!c.parentId || !byId.has(c.parentId) || visited.has(id)) {
        return c.name;
      }
      visited.add(id);
      return `${getPath(c.parentId, visited)} > ${c.name}`;
    };
    const map = new Map<number, string>();
    for (const c of categories) map.set(c.bcCategoryId, getPath(c.bcCategoryId));
    return map;
  }, [categories]);

  const runAnalysis = React.useCallback(async () => {
    if (!open || products.length === 0) return;
    setLoading(true);
    setError(null);
    setSaveOutcome(null);
    setConfirmBulkSave(false);
    setRulePrompt(null);
    setRuleCreatedMsg(null);

    try {
      const catsRes = await fetch("/api/categories", { cache: "no-store" });
      if (catsRes.ok) {
        const catsJson = await catsRes.json();
        setCategories(catsJson.categories ?? []);
      }

      const suggestPayload =
        products.length === 1
          ? { product: products[0] }
          : { productIds: products.map((p) => p.bcProductId) };

      const res = await fetch("/api/category-suggestions/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(suggestPayload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to generate suggestions");
      }

      const resList: ProductSuggestionResult[] = json.results ?? [];
      setResults(resList);
      setSummary(json.summary ?? null);

      const initialDrafts = new Map<number, ProductDraftState>();
      for (const r of resList) {
        // Pre-select High and Medium confidence suggestions that aren't already assigned
        const preSelected = new Set(
          r.suggestions
            .filter((s) => !s.isAlreadyAssigned && s.score >= 25)
            .map((s) => s.categoryId)
        );
        initialDrafts.set(r.bcProductId, {
          existingIds: r.existingCategoryIds,
          keptExistingIds: new Set(r.existingCategoryIds),
          acceptedSuggestedIds: preSelected,
          manualAddedIds: new Set(),
        });
      }
      setDrafts(initialDrafts);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze products"
      );
    } finally {
      setLoading(false);
    }
  }, [open, products]);

  React.useEffect(() => {
    if (!open || products.length === 0) return;
    let cancelled = false;
    const run = async () => {
      await Promise.resolve();
      if (cancelled) return;
      await runAnalysis();
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, products.length, runAnalysis]);

  const filteredManualCategories = React.useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    const list = categories.map((c) => ({
      ...c,
      path: categoryPathMap.get(c.bcCategoryId) ?? c.name,
    }));
    list.sort((a, b) => a.path.localeCompare(b.path));
    if (!q) return list;
    return list.filter((c) => c.path.toLowerCase().includes(q));
  }, [categories, categoryPathMap, manualSearch]);

  if (!open) return null;

  const updateDraft = (
    productId: number,
    updater: (prev: ProductDraftState) => ProductDraftState
  ) => {
    setDrafts((prev) => {
      const next = new Map(prev);
      const curr = next.get(productId);
      if (curr) next.set(productId, updater(curr));
      return next;
    });
  };

  const toggleSuggestedCategory = (productId: number, catId: number) => {
    updateDraft(productId, (d) => {
      const next = new Set(d.acceptedSuggestedIds);
      if (next.has(catId)) next.delete(catId);
      else next.add(catId);
      return { ...d, acceptedSuggestedIds: next };
    });
  };

  const removeExistingCategory = (productId: number, catId: number) => {
    updateDraft(productId, (d) => {
      const next = new Set(d.keptExistingIds);
      next.delete(catId);
      return { ...d, keptExistingIds: next };
    });
  };

  const acceptAllForProduct = (r: ProductSuggestionResult) => {
    updateDraft(r.bcProductId, (d) => ({
      ...d,
      acceptedSuggestedIds: new Set(
        r.suggestions
          .filter((s) => !d.keptExistingIds.has(s.categoryId))
          .map((s) => s.categoryId)
      ),
    }));
  };

  const clearSuggestionsForProduct = (productId: number) => {
    updateDraft(productId, (d) => ({
      ...d,
      acceptedSuggestedIds: new Set(),
    }));
  };

  const addManualCategory = (r: ProductSuggestionResult, catId: number) => {
    const wasSuggested = r.suggestions.some((s) => s.categoryId === catId);
    updateDraft(r.bcProductId, (d) => {
      if (d.keptExistingIds.has(catId)) return d;
      const nextManual = new Set(d.manualAddedIds);
      nextManual.add(catId);
      return { ...d, manualAddedIds: nextManual };
    });
    setAddingForProductId(null);
    setManualSearch("");

    if (!wasSuggested) {
      const catName = categoryPathMap.get(catId) ?? `#${catId}`;
      const keywords = extractCandidateKeywords(r.productName, r.brandName);
      setRulePrompt({
        productName: r.productName,
        brandName: r.brandName,
        categoryId: catId,
        categoryName: catName,
        ruleName: `${catName.split(">").pop()?.trim() ?? catName} — Custom`,
        keywordsText: keywords.join(", "),
      });
    }
  };

  const removeManualCategory = (productId: number, catId: number) => {
    updateDraft(productId, (d) => {
      const next = new Set(d.manualAddedIds);
      next.delete(catId);
      return { ...d, manualAddedIds: next };
    });
  };

  const getFinalCategoryIds = (productId: number): number[] => {
    const d = drafts.get(productId);
    if (!d) return [];
    return Array.from(
      new Set([
        ...d.keptExistingIds,
        ...d.acceptedSuggestedIds,
        ...d.manualAddedIds,
      ])
    );
  };

  const totalPendingChanges = results.reduce((count, r) => {
    const d = drafts.get(r.bcProductId);
    if (!d) return count;
    const finalIds = getFinalCategoryIds(r.bcProductId);
    const sameSize = finalIds.length === d.existingIds.length;
    const existingSet = new Set(d.existingIds);
    const unchanged = sameSize && finalIds.every((id) => existingSet.has(id));
    return unchanged ? count : count + 1;
  }, 0);

  const handleCreateRuleFromDecision = async () => {
    if (!rulePrompt) return;
    const keywords = rulePrompt.keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!rulePrompt.ruleName.trim() || keywords.length === 0) return;

    setSavingRule(true);
    try {
      const res = await fetch("/api/category-suggestions/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: rulePrompt.ruleName.trim(),
          keywords,
          negativeKeywords: [],
          searchFields: ["name", "description"],
          categoryIds: [rulePrompt.categoryId],
          matchMode: "ANY",
          priority: 10,
          enabled: true,
          notes: `Created from manual assignment on "${rulePrompt.productName}"`,
        }),
      });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "Failed to create rule");
      }
      setRuleCreatedMsg(`Rule "${rulePrompt.ruleName.trim()}" saved.`);
      setRulePrompt(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create rule");
    } finally {
      setSavingRule(false);
    }
  };

  const handleSaveCategories = async () => {
    if (isBulk && !confirmBulkSave) {
      setConfirmBulkSave(true);
      return;
    }

    setSaving(true);
    setError(null);
    const succeededIds: number[] = [];
    const failed: Array<{ bcProductId: number; name: string; error: string }> =
      [];

    try {
      const feedbackItems: Array<{
        bcProductId: number;
        productName: string;
        brandName: string;
        categoryId: number;
        ruleId: string | null;
        action: "ACCEPTED" | "REJECTED" | "MANUAL_ADD" | "MANUAL_REMOVE";
        matchedKeywords: string[];
      }> = [];

      for (const r of results) {
        const d = drafts.get(r.bcProductId);
        if (!d) continue;

        const finalIds = getFinalCategoryIds(r.bcProductId);
        const existingSet = new Set(d.existingIds);
        const unchanged =
          finalIds.length === d.existingIds.length &&
          finalIds.every((id) => existingSet.has(id));

        // Record feedback for suggestions & manual decisions
        for (const s of r.suggestions) {
          if (s.isAlreadyAssigned) continue;
          const primaryRule = s.matchedRules[0];
          const accepted = d.acceptedSuggestedIds.has(s.categoryId);
          feedbackItems.push({
            bcProductId: r.bcProductId,
            productName: r.productName,
            brandName: r.brandName,
            categoryId: s.categoryId,
            ruleId: primaryRule?.ruleId ?? null,
            action: accepted ? "ACCEPTED" : "REJECTED",
            matchedKeywords: primaryRule?.matchedKeywords ?? [],
          });
        }

        for (const addedId of d.manualAddedIds) {
          feedbackItems.push({
            bcProductId: r.bcProductId,
            productName: r.productName,
            brandName: r.brandName,
            categoryId: addedId,
            ruleId: null,
            action: "MANUAL_ADD",
            matchedKeywords: [],
          });
        }

        for (const origId of d.existingIds) {
          if (!d.keptExistingIds.has(origId)) {
            feedbackItems.push({
              bcProductId: r.bcProductId,
              productName: r.productName,
              brandName: r.brandName,
              categoryId: origId,
              ruleId: null,
              action: "MANUAL_REMOVE",
              matchedKeywords: [],
            });
          }
        }

        if (unchanged) {
          succeededIds.push(r.bcProductId);
          continue;
        }

        const removedIds = d.existingIds.filter(
          (id) => !d.keptExistingIds.has(id)
        );
        const addedIds = [
          ...Array.from(d.acceptedSuggestedIds),
          ...Array.from(d.manualAddedIds),
        ].filter((id) => !existingSet.has(id));

        try {
          if (removedIds.length === 0 && addedIds.length > 0) {
            // Pure addition: use "add" mode so unrelated live BC categories are always preserved
            const res = await fetch("/api/products/categories", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                productIds: [r.bcProductId],
                categoryIds: addedIds,
                mode: "add",
              }),
            });
            const json = await res.json();
            if (!res.ok || (json.failed && json.failed.length > 0)) {
              throw new Error(
                json.failed?.[0]?.error ||
                  json.error ||
                  "Failed to add categories"
              );
            }
          } else {
            // Explicit additions + removals
            const res = await fetch("/api/products/categories", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                productIds: [r.bcProductId],
                categoryIds: finalIds,
                mode: "replace",
              }),
            });
            const json = await res.json();
            if (!res.ok || (json.failed && json.failed.length > 0)) {
              throw new Error(
                json.failed?.[0]?.error ||
                  json.error ||
                  "Failed to update categories"
              );
            }
          }
          succeededIds.push(r.bcProductId);
        } catch (err) {
          failed.push({
            bcProductId: r.bcProductId,
            name: r.productName,
            error:
              err instanceof Error ? err.message : "Failed to save categories",
          });
        }
      }

      if (feedbackItems.length > 0) {
        await fetch("/api/category-suggestions/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: feedbackItems.slice(0, 500) }),
        }).catch(() => {
          // Non-fatal if feedback logging fails
        });
      }

      setSaveOutcome({ succeededIds, failed });
      setConfirmBulkSave(false);
      if (succeededIds.length > 0) {
        onSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  const confidenceBadgeVariant = (c: CategorySuggestion["confidence"]) => {
    if (c === "High") return "success" as const;
    if (c === "Medium") return "warning" as const;
    return "default" as const;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-surface shadow-xl text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <div>
              <h3 className="text-sm font-semibold">
                {isBulk
                  ? `Suggest Categories (${products.length} Products)`
                  : "Suggest Categories"}
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Rule-based local suggestions. BigCommerce is only updated when
                you click Save Categories.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary Bar for Bulk */}
        {isBulk && summary && !loading && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 border-b border-border bg-surface-muted/40 px-4 py-2.5 text-[11px]">
            <div>
              <span className="text-muted-foreground">Analyzed:</span>{" "}
              <span className="font-semibold">{summary.totalAnalyzed}</span>
            </div>
            <div>
              <span className="text-muted-foreground">With suggestions:</span>{" "}
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {summary.withSuggestions}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">No suggestions:</span>{" "}
              <span className="font-semibold">{summary.withoutSuggestions}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Manual review:</span>{" "}
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {summary.needsManualReview}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">New assignments:</span>{" "}
              <span className="font-semibold">
                {summary.totalSuggestedAssignments}
              </span>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 p-2.5 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {ruleCreatedMsg && (
            <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{ruleCreatedMsg}</span>
            </div>
          )}

          {rulePrompt && (
            <div className="rounded-md border border-primary/40 bg-primary/5 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold flex items-center gap-1.5">
                  <BookmarkPlus className="h-4 w-4 text-primary" />
                  Create a rule from this decision?
                </span>
                <button
                  type="button"
                  onClick={() => setRulePrompt(null)}
                  className="text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Save a reusable rule for{" "}
                <span className="font-medium text-foreground">
                  {rulePrompt.categoryName}
                </span>
                :
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={rulePrompt.ruleName}
                  onChange={(e) =>
                    setRulePrompt({ ...rulePrompt, ruleName: e.target.value })
                  }
                  placeholder="Rule name"
                  className="h-7 rounded border border-border bg-surface px-2 text-xs"
                />
                <input
                  type="text"
                  value={rulePrompt.keywordsText}
                  onChange={(e) =>
                    setRulePrompt({
                      ...rulePrompt,
                      keywordsText: e.target.value,
                    })
                  }
                  placeholder="Keywords (comma separated)"
                  className="h-7 rounded border border-border bg-surface px-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7"
                  onClick={() => setRulePrompt(null)}
                >
                  Skip
                </Button>
                <Button
                  size="sm"
                  className="h-7"
                  disabled={savingRule}
                  onClick={() => void handleCreateRuleFromDecision()}
                >
                  {savingRule ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : null}
                  Save New Rule
                </Button>
              </div>
            </div>
          )}

          {saveOutcome && (
            <div className="rounded-md border border-border bg-surface-muted/40 p-3 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  Updated {saveOutcome.succeededIds.length} product
                  {saveOutcome.succeededIds.length === 1 ? "" : "s"} in
                  BigCommerce.
                </span>
              </div>
              {saveOutcome.failed.length > 0 && (
                <div className="space-y-1 text-red-600 dark:text-red-400">
                  <div className="font-medium">
                    {saveOutcome.failed.length} failed:
                  </div>
                  {saveOutcome.failed.map((f) => (
                    <div key={f.bcProductId}>
                      • {f.name}: {f.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Analyzing product details against your rules...
            </div>
          ) : (
            results.map((r) => {
              const draft = drafts.get(r.bcProductId);
              if (!draft) return null;

              return (
                <div
                  key={r.bcProductId}
                  className="rounded-md border border-border bg-surface p-3 space-y-3"
                >
                  {/* Product Header & Quick Actions */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm">
                        {r.productName}
                      </div>
                      {r.brandName && (
                        <div className="text-[11px] text-muted-foreground">
                          Brand: {r.brandName}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => acceptAllForProduct(r)}
                        disabled={r.suggestions.length === 0}
                      >
                        Accept All Suggested
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() => clearSuggestionsForProduct(r.bcProductId)}
                        disabled={draft.acceptedSuggestedIds.size === 0}
                      >
                        Clear Suggestions
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7"
                        onClick={() =>
                          setAddingForProductId(
                            addingForProductId === r.bcProductId
                              ? null
                              : r.bcProductId
                          )
                        }
                      >
                        <Plus className="h-3 w-3" />
                        Add Category
                      </Button>
                    </div>
                  </div>

                  {/* Current Assigned Categories */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Current:
                    </span>
                    {Array.from(draft.keptExistingIds).length === 0 &&
                    Array.from(draft.manualAddedIds).length === 0 ? (
                      <span className="text-[11px] italic text-muted-foreground">
                        None
                      </span>
                    ) : null}
                    {Array.from(draft.keptExistingIds).map((catId) => (
                      <Badge
                        key={`existing-${catId}`}
                        variant="default"
                        className="gap-1"
                      >
                        {categoryPathMap.get(catId) ?? `#${catId}`}
                        <button
                          type="button"
                          onClick={() =>
                            removeExistingCategory(r.bcProductId, catId)
                          }
                          title="Remove category"
                          className="ml-0.5 hover:text-red-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                    {Array.from(draft.manualAddedIds).map((catId) => (
                      <Badge
                        key={`manual-${catId}`}
                        variant="primary"
                        className="gap-1"
                      >
                        + {categoryPathMap.get(catId) ?? `#${catId}`}
                        <button
                          type="button"
                          onClick={() =>
                            removeManualCategory(r.bcProductId, catId)
                          }
                          title="Remove added category"
                          className="ml-0.5 hover:text-red-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>

                  {/* Inline Add Category Picker */}
                  {addingForProductId === r.bcProductId && (
                    <div className="rounded border border-border bg-surface-muted/40 p-2 space-y-2">
                      <input
                        type="text"
                        value={manualSearch}
                        onChange={(e) => setManualSearch(e.target.value)}
                        placeholder="Search BigCommerce categories..."
                        className="h-7 w-full rounded border border-border bg-surface px-2 text-xs"
                        autoFocus
                      />
                      <div className="max-h-36 overflow-y-auto space-y-0.5">
                        {filteredManualCategories.map((cat) => {
                          const alreadyIn =
                            draft.keptExistingIds.has(cat.bcCategoryId) ||
                            draft.manualAddedIds.has(cat.bcCategoryId) ||
                            draft.acceptedSuggestedIds.has(cat.bcCategoryId);
                          return (
                            <button
                              key={cat.bcCategoryId}
                              type="button"
                              disabled={alreadyIn}
                              onClick={() =>
                                addManualCategory(r, cat.bcCategoryId)
                              }
                              className="w-full text-left px-2 py-1 rounded hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
                            >
                              {cat.path}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Suggestions Table */}
                  {r.suggestions.length === 0 ? (
                    <div className="rounded border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground">
                      No matching rules found for this product. Use{" "}
                      <span className="font-medium">Add Category</span> to
                      assign manually or create a rule in Settings.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded border border-border">
                      <table className="w-full text-xs">
                        <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] text-muted-foreground">
                          <tr>
                            <th className="px-2.5 py-1.5">Suggested Category</th>
                            <th className="px-2.5 py-1.5">Reason</th>
                            <th className="px-2.5 py-1.5">Relevance</th>
                            <th className="px-2.5 py-1.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {r.suggestions.map((s) => {
                            const selected = draft.acceptedSuggestedIds.has(
                              s.categoryId
                            );
                            const alreadyAssigned = draft.keptExistingIds.has(
                              s.categoryId
                            );
                            return (
                              <tr
                                key={s.categoryId}
                                className="hover:bg-surface-muted/30"
                              >
                                <td className="px-2.5 py-2 font-medium">
                                  {s.categoryPath}
                                </td>
                                <td className="px-2.5 py-2 text-[11px] text-muted-foreground">
                                  {s.reasons.join("; ")}
                                </td>
                                <td className="px-2.5 py-2 whitespace-nowrap">
                                  <Badge
                                    variant={confidenceBadgeVariant(
                                      s.confidence
                                    )}
                                  >
                                    {s.confidence} ({s.score})
                                  </Badge>
                                </td>
                                <td className="px-2.5 py-2 text-right whitespace-nowrap">
                                  {alreadyAssigned ? (
                                    <Badge variant="default">
                                      Already assigned
                                    </Badge>
                                  ) : (
                                    <Button
                                      size="sm"
                                      variant={
                                        selected ? "default" : "outline"
                                      }
                                      className="h-6 px-2 text-[11px]"
                                      onClick={() =>
                                        toggleSuggestedCategory(
                                          r.bcProductId,
                                          s.categoryId
                                        )
                                      }
                                    >
                                      {selected ? "Selected" : "Select"}
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
          <div className="text-[11px] text-muted-foreground">
            {totalPendingChanges} product
            {totalPendingChanges === 1 ? "" : "s"} with pending category changes
          </div>
          <div className="flex items-center gap-2">
            {confirmBulkSave && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                Confirm applying changes to {totalPendingChanges} products in
                BigCommerce?
              </span>
            )}
            <Button variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
            <Button
              size="sm"
              disabled={loading || saving || totalPendingChanges === 0}
              onClick={() => void handleSaveCategories()}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {confirmBulkSave
                ? "Confirm & Save to BigCommerce"
                : "Save Categories"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
