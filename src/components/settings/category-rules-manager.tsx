"use client";

import * as React from "react";
import {
  Plus,
  Pencil,
  Trash2,
  Sparkles,
  RotateCcw,
  Check,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type {
  CategoryRecord,
  MatchMode,
  SearchField,
  SuggestionEngineSettings,
  SuggestionRule,
} from "@/lib/category-suggestions/types";

const SEARCH_FIELD_OPTIONS: Array<{ value: SearchField; label: string }> = [
  { value: "name", label: "Product Name" },
  { value: "description", label: "Description" },
  { value: "brandName", label: "Brand" },
  { value: "sku", label: "SKU" },
];

const MATCH_MODE_LABELS: Record<MatchMode, string> = {
  ANY: "Any keyword",
  ALL: "All keywords",
  PHRASE: "Exact phrase",
};

function parseListInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

export function CategoryRulesManager() {
  const [rules, setRules] = React.useState<SuggestionRule[]>([]);
  const [categories, setCategories] = React.useState<CategoryRecord[]>([]);
  const [settings, setSettings] = React.useState<SuggestionEngineSettings>({
    includeParentCategories: false,
    feedbackLearningEnabled: true,
    autoSeededRules: false,
  });
  const [feedbackCount, setFeedbackCount] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [statusMsg, setStatusMsg] = React.useState<string | null>(null);

  // Rule form state
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [ruleName, setRuleName] = React.useState("");
  const [keywordsText, setKeywordsText] = React.useState("");
  const [negativeKeywordsText, setNegativeKeywordsText] = React.useState("");
  const [matchMode, setMatchMode] = React.useState<MatchMode>("ANY");
  const [searchFields, setSearchFields] = React.useState<SearchField[]>([
    "name",
    "description",
  ]);
  const [selectedCategoryIds, setSelectedCategoryIds] = React.useState<
    number[]
  >([]);
  const [priority, setPriority] = React.useState(10);
  const [enabled, setEnabled] = React.useState(true);
  const [notes, setNotes] = React.useState("");
  const [catFilter, setCatFilter] = React.useState("");

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesRes, catsRes, settingsRes] = await Promise.all([
        fetch("/api/category-suggestions/rules", { cache: "no-store" }),
        fetch("/api/categories", { cache: "no-store" }),
        fetch("/api/category-suggestions/settings", { cache: "no-store" }),
      ]);
      if (rulesRes.ok) {
        const rJson = await rulesRes.json();
        setRules(rJson.rules ?? []);
      }
      if (catsRes.ok) {
        const cJson = await catsRes.json();
        setCategories(cJson.categories ?? []);
      }
      if (settingsRes.ok) {
        const sJson = await settingsRes.json();
        if (sJson.settings) setSettings(sJson.settings);
        setFeedbackCount(sJson.feedbackCount ?? 0);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load suggestion rules"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    const init = async () => {
      await Promise.resolve();
      if (!cancelled) {
        await loadAll();
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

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
    const result = new Map<number, string>();
    for (const c of categories) {
      result.set(c.bcCategoryId, getPath(c.bcCategoryId));
    }
    return result;
  }, [categories]);

  const filteredCategories = React.useMemo(() => {
    const q = catFilter.trim().toLowerCase();
    const list = categories.map((c) => ({
      ...c,
      path: categoryPathMap.get(c.bcCategoryId) ?? c.name,
    }));
    list.sort((a, b) => a.path.localeCompare(b.path));
    if (!q) return list;
    return list.filter((c) => c.path.toLowerCase().includes(q));
  }, [categories, categoryPathMap, catFilter]);

  const resetForm = () => {
    setEditingId(null);
    setRuleName("");
    setKeywordsText("");
    setNegativeKeywordsText("");
    setMatchMode("ANY");
    setSearchFields(["name", "description"]);
    setSelectedCategoryIds([]);
    setPriority(10);
    setEnabled(true);
    setNotes("");
    setCatFilter("");
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const openEditForm = (rule: SuggestionRule) => {
    setEditingId(rule.id);
    setRuleName(rule.name);
    setKeywordsText(rule.keywords.join(", "));
    setNegativeKeywordsText(rule.negativeKeywords.join(", "));
    setMatchMode(rule.matchMode);
    setSearchFields(rule.searchFields);
    setSelectedCategoryIds(rule.categoryIds);
    setPriority(rule.priority);
    setEnabled(rule.enabled);
    setNotes(rule.notes);
    setCatFilter("");
    setFormOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    const keywords = parseListInput(keywordsText);
    const negativeKeywords = parseListInput(negativeKeywordsText);
    if (!ruleName.trim()) {
      setError("Rule name is required.");
      return;
    }
    if (keywords.length === 0) {
      setError("Add at least one keyword or phrase.");
      return;
    }
    if (searchFields.length === 0) {
      setError("Select at least one field to search.");
      return;
    }
    if (selectedCategoryIds.length === 0) {
      setError("Select at least one BigCommerce category.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/category-suggestions/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingId ? { id: editingId } : {}),
          name: ruleName.trim(),
          keywords,
          negativeKeywords,
          searchFields,
          categoryIds: selectedCategoryIds,
          matchMode,
          priority: Number(priority) || 10,
          enabled,
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to save rule");
      setRules(json.rules ?? []);
      setFormOpen(false);
      resetForm();
      setStatusMsg(editingId ? "Rule updated." : "Rule created.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save rule");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (rule: SuggestionRule) => {
    setError(null);
    try {
      const res = await fetch("/api/category-suggestions/rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: rule.id, enabled: !rule.enabled }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update rule");
      setRules(json.rules ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update rule");
    }
  };

  const handleDeleteRule = async (id: string) => {
    setError(null);
    try {
      const res = await fetch(
        `/api/category-suggestions/rules?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete rule");
      setRules(json.rules ?? []);
      setStatusMsg("Rule deleted.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete rule");
    }
  };

  const handleSeedStarterRules = async () => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/category-suggestions/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seedStarter" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to seed starter rules");
      setRules(json.rules ?? []);
      setStatusMsg(`Added ${json.added ?? 0} starter rules.`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to seed starter rules"
      );
    } finally {
      setSaving(false);
    }
  };

  const updateEngineSetting = async (
    patch: Partial<SuggestionEngineSettings>
  ) => {
    setError(null);
    try {
      const res = await fetch("/api/category-suggestions/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update setting");
      if (json.settings) setSettings(json.settings);
      setFeedbackCount(json.feedbackCount ?? feedbackCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update setting");
    }
  };

  const handleResetFeedback = async () => {
    if (
      !window.confirm(
        "Reset all recorded category suggestion feedback? Your configured rules will not be changed."
      )
    ) {
      return;
    }
    setError(null);
    try {
      const res = await fetch("/api/category-suggestions/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resetFeedback" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to reset feedback");
      setFeedbackCount(0);
      setStatusMsg("Learned feedback adjustments have been reset.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset feedback");
    }
  };

  const toggleSearchField = (field: SearchField) => {
    setSearchFields((prev) =>
      prev.includes(field) ? prev.filter((f) => f !== field) : [...prev, field]
    );
  };

  const toggleCategoryId = (id: number) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            Category Suggestion Rules
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-1">
            Local, rule-based category matching using your actual BigCommerce
            categories. Suggestions never modify BigCommerce until you save.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleSeedStarterRules()}
            disabled={saving}
          >
            Load Starter Rules
          </Button>
          <Button size="sm" onClick={openCreateForm}>
            <Plus className="h-3.5 w-3.5" />
            New Rule
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Engine Options & Feedback Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface-muted/40 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includeParentCategories}
                onChange={(e) =>
                  void updateEngineSetting({
                    includeParentCategories: e.target.checked,
                  })
                }
                className="rounded border-border"
              />
              <span>Include parent categories (excludes Shop All)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.feedbackLearningEnabled}
                onChange={(e) =>
                  void updateEngineSetting({
                    feedbackLearningEnabled: e.target.checked,
                  })
                }
                className="rounded border-border"
              />
              <span>Use feedback-based relevance adjustments</span>
            </label>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">
              {feedbackCount} feedback decisions
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleResetFeedback()}
              disabled={feedbackCount === 0}
              className="h-7"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Feedback
            </Button>
          </div>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {statusMsg && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-600 dark:text-emerald-400">
            <Check className="h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* Create / Edit Rule Form */}
        {formOpen && (
          <form
            onSubmit={(e) => void handleSaveRule(e)}
            className="rounded-md border border-border bg-surface-muted/30 p-4 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-semibold text-sm">
                {editingId ? "Edit Suggestion Rule" : "Create Suggestion Rule"}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  resetForm();
                }}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-medium mb-1">Rule Name *</label>
                <input
                  type="text"
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="e.g. Vitamin B12"
                  className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Match Behavior</label>
                <select
                  value={matchMode}
                  onChange={(e) => setMatchMode(e.target.value as MatchMode)}
                  className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="ANY">Any keyword</option>
                  <option value="ALL">All keywords</option>
                  <option value="PHRASE">Exact phrase</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Priority / Weight (0–100)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">
                  Keywords or Phrases * (comma or newline separated)
                </label>
                <textarea
                  rows={3}
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="Vitamin B12, Methylcobalamin, Methyl B12"
                  className="w-full rounded-md border border-border bg-surface p-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">
                  Negative Keywords (optional — excludes rule if matched)
                </label>
                <textarea
                  rows={3}
                  value={negativeKeywordsText}
                  onChange={(e) => setNegativeKeywordsText(e.target.value)}
                  placeholder="Shampoo, Pet, Dog"
                  className="w-full rounded-md border border-border bg-surface p-2 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Fields to Search</label>
                <div className="flex flex-wrap gap-3 pt-1">
                  {SEARCH_FIELD_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className="flex items-center gap-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={searchFields.includes(opt.value)}
                        onChange={() => toggleSearchField(opt.value)}
                        className="rounded border-border"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional description of when this rule applies"
                  className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium">
                  Suggested BigCommerce Categories * ({selectedCategoryIds.length}{" "}
                  selected)
                </label>
                <input
                  type="text"
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  placeholder="Filter categories..."
                  className="h-7 w-52 rounded border border-border bg-surface px-2 text-xs"
                />
              </div>
              <div className="max-h-44 overflow-y-auto rounded-md border border-border bg-surface p-2 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1">
                {filteredCategories.map((cat) => (
                  <label
                    key={cat.bcCategoryId}
                    className="flex items-center gap-1.5 rounded px-1.5 py-1 hover:bg-surface-muted cursor-pointer truncate"
                    title={cat.path}
                  >
                    <input
                      type="checkbox"
                      checked={selectedCategoryIds.includes(cat.bcCategoryId)}
                      onChange={() => toggleCategoryId(cat.bcCategoryId)}
                      className="rounded border-border shrink-0"
                    />
                    <span className="truncate">{cat.path}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  className="rounded border-border"
                />
                <span>Rule enabled</span>
              </label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFormOpen(false);
                    resetForm();
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {editingId ? "Save Changes" : "Create Rule"}
                </Button>
              </div>
            </div>
          </form>
        )}

        {/* Rules Table */}
        {loading ? (
          <div className="py-6 text-center text-xs text-muted-foreground">
            Loading category suggestion rules...
          </div>
        ) : rules.length === 0 ? (
          <div className="py-6 text-center text-xs text-muted-foreground">
            No category suggestion rules configured yet. Click{" "}
            <span className="font-medium">New Rule</span> or{" "}
            <span className="font-medium">Load Starter Rules</span> to get
            started.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Rule</th>
                  <th className="px-3 py-2">Keywords</th>
                  <th className="px-3 py-2">Fields</th>
                  <th className="px-3 py-2">Suggested Categories</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rules.map((rule) => (
                  <tr
                    key={rule.id}
                    className={`hover:bg-surface-muted/40 ${
                      rule.enabled ? "" : "opacity-60"
                    }`}
                  >
                    <td className="px-3 py-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(rule)}
                        className="cursor-pointer"
                        title="Toggle enabled"
                      >
                        <Badge variant={rule.enabled ? "success" : "default"}>
                          {rule.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <div className="font-semibold">{rule.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {MATCH_MODE_LABELS[rule.matchMode]} · Priority{" "}
                        {rule.priority}
                      </div>
                      {rule.notes && (
                        <div className="text-[11px] text-muted-foreground mt-0.5 max-w-xs truncate">
                          {rule.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top max-w-xs">
                      <div className="flex flex-wrap gap-1">
                        {rule.keywords.slice(0, 5).map((kw) => (
                          <Badge key={kw} variant="default" className="text-[10px]">
                            {kw}
                          </Badge>
                        ))}
                        {rule.keywords.length > 5 && (
                          <span className="text-[11px] text-muted-foreground">
                            +{rule.keywords.length - 5} more
                          </span>
                        )}
                      </div>
                      {rule.negativeKeywords.length > 0 && (
                        <div className="text-[11px] text-red-600 dark:text-red-400 mt-1">
                          Excludes: {rule.negativeKeywords.join(", ")}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top whitespace-nowrap text-[11px] text-muted-foreground">
                      {rule.searchFields.join(", ")}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <div className="flex flex-wrap gap-1">
                        {rule.categoryIds.map((catId) => (
                          <Badge key={catId} variant="default" className="text-[10px]">
                            {categoryPathMap.get(catId) ?? `#${catId}`}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 align-top text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(rule)}
                        className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRule(rule.id)}
                        className="inline-flex items-center gap-1 text-red-600 hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
