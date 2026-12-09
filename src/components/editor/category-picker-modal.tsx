"use client";

import * as React from "react";
import {
  X,
  Search,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  FolderTree,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface CategoryRecord {
  bcCategoryId: number;
  parentId: number;
  name: string;
  isVisible?: boolean;
  sortOrder?: number;
}

interface CategoryNode extends CategoryRecord {
  children: CategoryNode[];
}

interface CategoryPickerModalProps {
  open: boolean;
  productIds: number[];
  productLabel: string;
  initialCategoryIds: number[];
  onClose: () => void;
  onSaved: () => void;
}

function buildCategoryTree(flat: CategoryRecord[]): {
  roots: CategoryNode[];
  byId: Map<number, CategoryNode>;
} {
  const byId = new Map<number, CategoryNode>();
  for (const c of flat) {
    byId.set(c.bcCategoryId, { ...c, children: [] });
  }
  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId && byId.has(node.parentId)) {
      byId.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return { roots, byId };
}

export function CategoryPickerModal({
  open,
  productIds,
  productLabel,
  initialCategoryIds,
  onClose,
  onSaved,
}: CategoryPickerModalProps) {
  const isBulk = productIds.length > 1;
  const [categories, setCategories] = React.useState<CategoryRecord[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [search, setSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<number>>(
    () => new Set(isBulk ? [] : initialCategoryIds)
  );
  const [expandedIds, setExpandedIds] = React.useState<Set<number>>(new Set());
  const [bulkMode, setBulkMode] = React.useState<"add" | "remove" | "replace">("add");
  const [confirmReplace, setConfirmReplace] = React.useState(false);

  const [saving, setSaving] = React.useState(false);
  const [result, setResult] = React.useState<{
    succeededIds: number[];
    failed: Array<{ bcProductId: number; name: string; sku: string; error: string }>;
  } | null>(null);

  const loadCategories = React.useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/categories${forceRefresh ? "?refresh=true" : ""}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load categories");
      setCategories(json.categories ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load categories");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    void loadCategories(false);
  }, [open, loadCategories]);

  const { roots, byId } = React.useMemo(
    () => buildCategoryTree(categories),
    [categories]
  );

  // Auto-expand parents of initially selected categories or search matches
  const visibleMatchIds = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set<number>();
    const addWithAncestors = (catId: number) => {
      let curr: CategoryNode | undefined = byId.get(catId);
      while (curr) {
        matched.add(curr.bcCategoryId);
        curr = curr.parentId ? byId.get(curr.parentId) : undefined;
      }
    };
    for (const c of categories) {
      if (c.name.toLowerCase().includes(q)) {
        addWithAncestors(c.bcCategoryId);
      }
    }
    return matched;
  }, [search, categories, byId]);

  if (!open) return null;

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async (targetProductIds: number[]) => {
    if (targetProductIds.length === 0) return;
    if (isBulk && bulkMode === "replace" && !confirmReplace) return;

    setSaving(true);
    setError(null);
    const allSucceeded: number[] = [];
    const allFailed: Array<{
      bcProductId: number;
      name: string;
      sku: string;
      error: string;
    }> = [];

    try {
      const catArray = Array.from(selectedIds);
      const effectiveMode = isBulk ? bulkMode : "replace";

      for (let i = 0; i < targetProductIds.length; i += 10) {
        const chunk = targetProductIds.slice(i, i + 10);
        const res = await fetch("/api/products/categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productIds: chunk,
            categoryIds: catArray,
            mode: effectiveMode,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          for (const id of chunk) {
            allFailed.push({
              bcProductId: id,
              name: `Product #${id}`,
              sku: "",
              error: json.error || "Category update failed",
            });
          }
        } else {
          allSucceeded.push(...(json.succeededIds ?? []));
          allFailed.push(...(json.failed ?? []));
        }
      }

      setResult({ succeededIds: allSucceeded, failed: allFailed });
      if (allSucceeded.length > 0) {
        onSaved();
        if (allFailed.length === 0 && !isBulk) {
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save categories");
    } finally {
      setSaving(false);
    }
  };

  const renderNode = (node: CategoryNode, depth = 0): React.ReactNode => {
    if (visibleMatchIds && !visibleMatchIds.has(node.bcCategoryId)) {
      return null;
    }
    const hasChildren = node.children.length > 0;
    const isExpanded = Boolean(visibleMatchIds) || expandedIds.has(node.bcCategoryId);
    const isChecked = selectedIds.has(node.bcCategoryId);

    return (
      <div key={node.bcCategoryId}>
        <div
          className={`flex items-center gap-1.5 rounded px-2 py-1 hover:bg-surface-muted/60 ${
            isChecked ? "bg-primary/5" : ""
          }`}
          style={{ paddingLeft: `${depth * 18 + 8}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={() => toggleExpand(node.bcCategoryId)}
              className="p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {isExpanded ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
            </button>
          ) : (
            <span className="w-4 inline-block" />
          )}

          <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
            <input
              type="checkbox"
              checked={isChecked}
              onChange={() => toggleSelect(node.bcCategoryId)}
            />
            <span className="truncate">{node.name}</span>
            <span className="text-[10px] font-mono text-muted-foreground">
              #{node.bcCategoryId}
            </span>
          </label>
        </div>

        {hasChildren && isExpanded && (
          <div>{node.children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-lg border border-border bg-surface shadow-xl text-xs">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FolderTree className="h-4 w-4 text-primary shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold truncate">
                {isBulk
                  ? `Manage Categories (${productIds.length} Selected Products)`
                  : `Categories — ${productLabel}`}
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Updates BigCommerce product categories directly without modifying
                other fields.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              disabled={refreshing || loading}
              onClick={() => void loadCategories(true)}
              title="Refresh categories from BigCommerce"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
            <Button size="icon" variant="ghost" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {error && (
            <div className="rounded border border-red-500/30 bg-red-500/10 p-2.5 text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          {isBulk && (
            <div className="rounded-md border border-border bg-surface-muted/40 p-3 space-y-2">
              <div className="font-semibold">Bulk Operation Mode</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: "add", label: "Add to Existing" },
                    { id: "remove", label: "Remove Selected" },
                    { id: "replace", label: "Replace All" },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setBulkMode(m.id);
                      setConfirmReplace(false);
                    }}
                    className={`rounded border px-2 py-1.5 font-medium cursor-pointer transition-colors ${
                      bulkMode === m.id
                        ? m.id === "replace"
                          ? "border-red-500 bg-red-500/10 text-red-700 dark:text-red-400"
                          : "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background hover:bg-surface-muted"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {bulkMode === "replace" && (
                <label className="flex items-start gap-2 rounded border border-red-500/30 bg-red-500/5 p-2 text-[11px] text-red-700 dark:text-red-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmReplace}
                    onChange={(e) => setConfirmReplace(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I confirm replacing all existing category assignments on{" "}
                    <strong>{productIds.length}</strong> product(s).
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Selected Chips */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {Array.from(selectedIds).map((id) => {
                const cat = byId.get(id);
                return (
                  <Badge key={id} variant="primary" className="gap-1">
                    {cat?.name ?? `#${id}`}
                    <button
                      type="button"
                      onClick={() => toggleSelect(id)}
                      className="hover:opacity-75 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                );
              })}
            </div>
          )}

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search BigCommerce categories..."
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-xs"
            />
          </div>

          {/* Tree */}
          <div className="max-h-72 overflow-y-auto rounded-md border border-border bg-background p-2 space-y-0.5">
            {loading ? (
              <div className="py-8 text-center text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading BigCommerce categories...
              </div>
            ) : roots.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                No categories found. Click Refresh to sync from BigCommerce.
              </div>
            ) : (
              roots.map((r) => renderNode(r, 0))
            )}
          </div>

          {/* Result summary */}
          {result && (
            <div className="rounded-md border border-border bg-surface-muted/40 p-3 space-y-2">
              <div className="flex items-center gap-2 font-medium">
                {result.failed.length === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                )}
                <span>
                  Updated {result.succeededIds.length} product(s)
                  {result.failed.length > 0 &&
                    ` · ${result.failed.length} failed`}
                </span>
              </div>
              {result.failed.length > 0 && (
                <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-red-600">
                  {result.failed.map((f) => (
                    <div key={f.bcProductId}>
                      <strong>{f.name}</strong> ({f.sku || `#${f.bcProductId}`}):{" "}
                      {f.error}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <span className="text-[11px] text-muted-foreground">
            {selectedIds.size} category(ies) selected
          </span>
          <div className="flex items-center gap-2">
            {result && result.failed.length > 0 && !saving && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void handleSave(result.failed.map((f) => f.bcProductId))
                }
              >
                Retry Failed ({result.failed.length})
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onClose}
            >
              {result ? "Close" : "Cancel"}
            </Button>
            {(!result || result.failed.length > 0) && (
              <Button
                size="sm"
                disabled={
                  saving ||
                  (isBulk && selectedIds.size === 0) ||
                  (isBulk && bulkMode === "replace" && !confirmReplace)
                }
                onClick={() => void handleSave(productIds)}
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isBulk
                  ? `Apply to ${productIds.length} Product(s)`
                  : "Save Categories"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
