"use client";

import * as React from "react";
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Search,
  Play,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  RotateCcw,
  Link2,
  Trash2,
  ArrowUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime, formatNumber } from "@/lib/utils";

interface ConnectionStatus {
  configured: boolean;
  ok: boolean;
  totalRecords: number | null;
  error: string | null;
}

interface SizeSyncRun {
  id: string;
  status: string;
  totalPricingRecords: number;
  exactMatches: number;
  readyCount: number;
  upToDateCount: number;
  manualReviewCount: number;
  unmatchedCount: number;
  missingSizeCount: number;
  ambiguousCount: number;
  appliedCount: number;
  failedCount: number;
  createdAt: string;
}

interface SizeSyncItem {
  id: string;
  bcProductId: number | null;
  sku: string;
  brandName: string;
  pricingProductName: string;
  currentBcName: string;
  sizeDesc: string;
  interpretedSize: string;
  proposedName: string;
  matchStatus: string;
  reviewDecision: "PENDING" | "APPROVED" | "REJECTED";
  applyStatus: "PENDING" | "SUCCESS" | "FAILED" | "CONFLICT";
  isExcluded: boolean;
  errorMessage: string | null;
}

export function SizeSyncWorkspace() {
  const [connection, setConnection] = React.useState<ConnectionStatus | null>(
    null
  );
  const [testingConn, setTestingConn] = React.useState(false);

  const [activeRun, setActiveRun] = React.useState<SizeSyncRun | null>(null);
  const [recentRuns, setRecentRuns] = React.useState<SizeSyncRun[]>([]);
  const [items, setItems] = React.useState<SizeSyncItem[]>([]);
  const [pagination, setPagination] = React.useState({
    page: 1,
    pageSize: 100,
    total: 0,
    totalPages: 1,
  });

  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null);
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [brandFilter, setBrandFilter] = React.useState("all");
  const [hasSizeInName, setHasSizeInName] = React.useState<"all" | "yes" | "no">("all");
  const [excludedFilter, setExcludedFilter] = React.useState<"active" | "excluded" | "all">("active");
  const [sortBy, setSortBy] = React.useState<"matchStatus" | "brandName" | "sku" | "currentBcName">("matchStatus");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc");
  const [brands, setBrands] = React.useState<string[]>([]);
  const [excludedCount, setExcludedCount] = React.useState(0);
  const [orderedIds, setOrderedIds] = React.useState<string[]>([]);
  const [eligibleIds, setEligibleIds] = React.useState<string[]>([]);
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [page, setPage] = React.useState(1);

  const [loading, setLoading] = React.useState(true);
  const [previewing, setPreviewing] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [applyProgress, setApplyProgress] = React.useState<{
    processed: number;
    total: number;
    succeeded: number;
    failed: number;
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const anchorIdRef = React.useRef<string | null>(null);
  const [excludeConfirm, setExcludeConfirm] = React.useState<{
    action: "exclude" | "restore";
    mode: "selected" | "filtered";
    count: number;
  } | null>(null);
  const [excluding, setExcluding] = React.useState(false);
  const [editedProposed, setEditedProposed] = React.useState<
    Record<string, string>
  >({});

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadStatus = React.useCallback(
    async (opts?: { skipConnTest?: boolean; runId?: string | null }) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "100",
          status: statusFilter,
          brand: brandFilter,
          hasSizeInName,
          excluded: excludedFilter,
          sortBy,
          sortDir,
        });
        if (debouncedSearch) params.set("search", debouncedSearch);
        const targetRunId =
          opts?.runId !== undefined ? opts.runId : selectedRunId;
        if (targetRunId) params.set("runId", targetRunId);
        if (opts?.skipConnTest) params.set("skipConnTest", "true");

        const res = await fetch(`/api/size-sync/status?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load status");

        if (json.connection) setConnection(json.connection);
        setActiveRun(json.activeRun ?? null);
        setRecentRuns(json.recentRuns ?? []);
        setItems(json.items ?? []);
        setBrands(json.meta?.brands ?? []);
        setExcludedCount(json.meta?.excludedCount ?? 0);
        setOrderedIds(json.meta?.orderedIds ?? []);
        setEligibleIds(json.meta?.eligibleIds ?? []);
        setPagination(
          json.pagination ?? { page: 1, pageSize: 100, total: 0, totalPages: 1 }
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load status");
      } finally {
        setLoading(false);
      }
    },
    [page, statusFilter, brandFilter, hasSizeInName, excludedFilter, sortBy, sortDir, debouncedSearch, selectedRunId]
  );

  React.useEffect(() => {
    void loadStatus({ skipConnTest: connection !== null });
  }, [loadStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTestConnection = async () => {
    setTestingConn(true);
    setError(null);
    try {
      const res = await fetch("/api/size-sync/status?page=1&pageSize=1", {
        cache: "no-store",
      });
      const json = await res.json();
      if (json.connection) setConnection(json.connection);
    } finally {
      setTestingConn(false);
    }
  };

  const handlePreviewSizeUpdates = async () => {
    setPreviewing(true);
    setError(null);
    setSelectedIds(new Set());
    try {
      const res = await fetch("/api/size-sync/preview", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Preview failed");
      setSelectedRunId(json.run.id);
      setPage(1);
      await loadStatus({ skipConnTest: true, runId: json.run.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setPreviewing(false);
    }
  };

  const handleDecision = async (
    itemId: string,
    reviewDecision: "APPROVED" | "REJECTED" | "PENDING",
    proposedName?: string
  ) => {
    setError(null);
    const res = await fetch("/api/size-sync/decision", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, reviewDecision, proposedName }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || "Failed to save decision");
      return;
    }

    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              reviewDecision,
              proposedName: json.item.proposedName,
            }
          : it
      )
    );

    if (reviewDecision === "APPROVED") {
      setSelectedIds((prev) => new Set(prev).add(itemId));
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(itemId);
        return next;
      });
    }
  };

  const isItemSelectable = (item: SizeSyncItem) => {
    if (item.isExcluded) return false;
    if (!item.bcProductId) return false;
    if (item.applyStatus === "SUCCESS") return false;
    if (item.matchStatus === "READY_TO_UPDATE") return true;
    if (
      item.matchStatus === "MANUAL_REVIEW" &&
      item.reviewDecision === "APPROVED"
    ) {
      return true;
    }
    return false;
  };

  const handleSelectAllEligible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of eligibleIds) next.add(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const i of items) next.add(i.id);
      return next;
    });
  };

  const handleRowCheckboxClick = (
    _idx: number,
    itemId: string,
    shiftKey: boolean
  ) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const anchor = anchorIdRef.current;
      if (shiftKey && anchor) {
        const idxA = orderedIds.indexOf(anchor);
        const idxB = orderedIds.indexOf(itemId);
        if (idxA !== -1 && idxB !== -1) {
          const start = Math.min(idxA, idxB);
          const end = Math.max(idxA, idxB);
          const shouldSelect = !prev.has(itemId);
          for (let i = start; i <= end; i++) {
            const id = orderedIds[i];
            if (!id) continue;
            if (shouldSelect) next.add(id);
            else next.delete(id);
          }
          return next;
        }
      }

      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
    anchorIdRef.current = itemId;
  };

  const handleExecuteExclude = async () => {
    if (!activeRun || !excludeConfirm) return;
    setExcluding(true);
    setError(null);
    try {
      const payload =
        excludeConfirm.mode === "selected"
          ? {
              runId: activeRun.id,
              action: excludeConfirm.action,
              itemIds: Array.from(selectedIds),
            }
          : {
              runId: activeRun.id,
              action: excludeConfirm.action,
              filters: {
                status: statusFilter,
                brand: brandFilter,
                search: debouncedSearch,
                hasSizeInName,
              },
            };

      const res = await fetch("/api/size-sync/exclude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update exclusions");
      setExcludeConfirm(null);
      setSelectedIds(new Set());
      await loadStatus({ skipConnTest: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update exclusions");
    } finally {
      setExcluding(false);
    }
  };

  const handleToggleSort = (col: "brandName" | "sku" | "currentBcName" | "matchStatus") => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir("asc");
    }
    setPage(1);
  };

  const runApplyLoop = async (runId: string, jobId: string) => {
    let hasMore = true;
    while (hasMore) {
      const stepRes = await fetch("/api/size-sync/apply-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId, jobId, batchSize: 5 }),
      });
      const stepJson = await stepRes.json();
      if (!stepRes.ok) {
        throw new Error(stepJson.error || "Apply step failed");
      }
      setApplyProgress({
        processed: stepJson.job.processedItems,
        total: stepJson.job.totalItems,
        succeeded: stepJson.job.succeededItems,
        failed: stepJson.job.failedItems,
      });
      hasMore = Boolean(stepJson.hasMore);
    }
  };

  const handleApplySelected = async (retryFailed = false) => {
    if (!activeRun) return;
    setApplying(true);
    setError(null);
    try {
      const res = await fetch("/api/size-sync/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runId: activeRun.id,
          itemIds: retryFailed ? undefined : Array.from(selectedIds),
          retryFailed,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to start apply job");

      setApplyProgress({
        processed: 0,
        total: json.totalItems,
        succeeded: 0,
        failed: 0,
      });

      await runApplyLoop(activeRun.id, json.jobId);
      setSelectedIds(new Set());
      await loadStatus({ skipConnTest: true, runId: activeRun.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Apply failed");
    } finally {
      setApplying(false);
    }
  };

  const getStatusBadge = (item: SizeSyncItem) => {
    if (item.applyStatus === "SUCCESS") {
      return <Badge variant="success">Updated</Badge>;
    }
    if (item.applyStatus === "FAILED") {
      return <Badge variant="destructive">Failed</Badge>;
    }
    if (item.applyStatus === "CONFLICT") {
      return <Badge variant="warning">Name Conflict</Badge>;
    }
    switch (item.matchStatus) {
      case "READY_TO_UPDATE":
        return <Badge variant="primary">Ready to Update</Badge>;
      case "UP_TO_DATE":
        return <Badge variant="success">Up to Date</Badge>;
      case "MANUAL_REVIEW":
        return <Badge variant="warning">Manual Review</Badge>;
      case "MISSING_SIZE":
        return <Badge variant="default">Missing Size</Badge>;
      case "UNMATCHED_SKU":
        return <Badge variant="default">Unmatched SKU</Badge>;
      case "AMBIGUOUS_MATCH":
        return <Badge variant="destructive">Ambiguous Match</Badge>;
      default:
        return <Badge variant="default">{item.matchStatus}</Badge>;
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      {/* Header & Connection Status */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight">
              Product Size Sync (Genesis Pricing App)
            </h1>
            {connection?.ok ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" /> Pricing App Connected
              </Badge>
            ) : (
              <Badge variant="destructive">
                <XCircle className="h-3 w-3" />{" "}
                {connection ? "Disconnected" : "Checking..."}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Retrieves authoritative Size Desc values from the Genesis Pricing
            App, matches exact SKUs, and appends sizes to BigCommerce product
            names after review.
            {activeRun && (
              <span className="ml-2 font-medium text-foreground">
                Last retrieval: {formatDateTime(activeRun.createdAt)}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={testingConn || previewing || applying}
            onClick={() => void handleTestConnection()}
          >
            <Link2 className="h-3.5 w-3.5" />
            {testingConn ? "Testing..." : "Test Connection"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={previewing || applying || !connection?.ok}
            onClick={() => void handlePreviewSizeUpdates()}
          >
            {previewing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Preview Size Updates
          </Button>
          {activeRun && activeRun.failedCount > 0 && !applying && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleApplySelected(true)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Failed ({activeRun.failedCount})
            </Button>
          )}
          <Button
            size="sm"
            disabled={applying || previewing || selectedIds.size === 0}
            onClick={() => void handleApplySelected(false)}
          >
            {applying ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Apply Selected Updates ({selectedIds.size})
          </Button>
        </div>
      </div>

      {/* Connection error or operation error */}
      {(connection?.error || error) && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>{error ?? connection?.error}</div>
        </div>
      )}

      {/* Apply Progress Bar */}
      {applyProgress && (
        <Card>
          <CardContent className="p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between font-medium">
              <span>
                Applying Product Name Updates to BigCommerce...
              </span>
              <span>
                {applyProgress.processed} / {applyProgress.total} (
                {applyProgress.succeeded} succeeded, {applyProgress.failed}{" "}
                failed)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full bg-primary transition-all duration-200"
                style={{
                  width: `${Math.round(
                    (applyProgress.processed / Math.max(1, applyProgress.total)) *
                      100
                  )}%`,
                }}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Summary KPI Cards */}
      {activeRun && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <KpiCard
            label="Pricing Retrieved"
            value={activeRun.totalPricingRecords}
          />
          <KpiCard label="Exact SKU Matches" value={activeRun.exactMatches} />
          <KpiCard
            label="Eligible Updates"
            value={activeRun.readyCount}
            tone="text-primary"
          />
          <KpiCard
            label="Up to Date"
            value={activeRun.upToDateCount}
            tone="text-emerald-600 dark:text-emerald-400"
          />
          <KpiCard
            label="Manual Review"
            value={activeRun.manualReviewCount}
            tone="text-amber-600 dark:text-amber-400"
          />
          <KpiCard label="Unmatched BC SKUs" value={activeRun.unmatchedCount} />
          <KpiCard label="Missing Size" value={activeRun.missingSizeCount} />
          <KpiCard
            label="Ambiguous"
            value={activeRun.ambiguousCount}
            tone={
              activeRun.ambiguousCount > 0
                ? "text-red-600 dark:text-red-400"
                : undefined
            }
          />
        </div>
      )}

      {/* Filter & Run Selector Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, brand, product, size..."
                className="h-8 w-56 rounded-md border border-border bg-surface pl-8 pr-3 text-xs"
              />
            </div>

            <select
              value={brandFilter}
              onChange={(e) => {
                setBrandFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs max-w-[180px]"
            >
              <option value="all">All Brands</option>
              <option value="__none__">(No Brand)</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="READY_TO_UPDATE">Ready to Update</option>
              <option value="MANUAL_REVIEW">Manual Review</option>
              <option value="UP_TO_DATE">Up to Date</option>
              <option value="MISSING_SIZE">Missing Size</option>
              <option value="UNMATCHED_SKU">Unmatched SKU</option>
              <option value="AMBIGUOUS_MATCH">Ambiguous Match</option>
            </select>

            <select
              value={hasSizeInName}
              onChange={(e) => {
                setHasSizeInName(e.target.value as "all" | "yes" | "no");
                setPage(1);
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs"
            >
              <option value="all">Size in Name: Any</option>
              <option value="yes">Has Trailing Size</option>
              <option value="no">No Trailing Size</option>
            </select>

            <select
              value={excludedFilter}
              onChange={(e) => {
                setExcludedFilter(e.target.value as "active" | "excluded" | "all");
                setSelectedIds(new Set());
                setPage(1);
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs"
            >
              <option value="active">Active Sync List</option>
              <option value="excluded">Excluded ({excludedCount})</option>
              <option value="all">All (Active + Excluded)</option>
            </select>

            {(search || brandFilter !== "all" || statusFilter !== "all" || hasSizeInName !== "all" || excludedFilter !== "active") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearch("");
                  setDebouncedSearch("");
                  setBrandFilter("all");
                  setStatusFilter("all");
                  setHasSizeInName("all");
                  setExcludedFilter("active");
                  setPage(1);
                }}
              >
                Reset Filters
              </Button>
            )}
          </div>

          {recentRuns.length > 0 && (
            <select
              value={activeRun?.id ?? ""}
              onChange={(e) => {
                setSelectedRunId(e.target.value);
                setPage(1);
                setSelectedIds(new Set());
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs"
            >
              {recentRuns.map((r) => (
                <option key={r.id} value={r.id}>
                  Run {formatDateTime(r.createdAt)} ({r.status} &middot;{" "}
                  {r.appliedCount} applied)
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Selection & Exclusion Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground">
              Showing <strong>{formatNumber(pagination.total)}</strong> matching item(s)
              {selectedIds.size > 0 && (
                <>
                  {" "}&middot; <strong className="text-primary">{selectedIds.size}</strong> selected
                </>
              )}
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-7"
              onClick={handleSelectAllEligible}
              disabled={items.length === 0}
            >
              Select Eligible
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-7"
              onClick={handleSelectAllVisible}
              disabled={items.length === 0}
            >
              Select Page
            </Button>
            {selectedIds.size > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7"
                onClick={() => {
                  setSelectedIds(new Set());
                  anchorIdRef.current = null;
                }}
              >
                Clear
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {excludedFilter === "excluded" ? (
              <Button
                variant="outline"
                size="sm"
                className="h-7"
                disabled={selectedIds.size === 0 || excluding}
                onClick={() =>
                  setExcludeConfirm({
                    action: "restore",
                    mode: "selected",
                    count: selectedIds.size,
                  })
                }
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Selected ({selectedIds.size})
              </Button>
            ) : (
              <>
                {selectedIds.size > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-amber-700 dark:text-amber-400 border-amber-500/40"
                    disabled={excluding}
                    onClick={() =>
                      setExcludeConfirm({
                        action: "exclude",
                        mode: "selected",
                        count: selectedIds.size,
                      })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove from Size Sync ({selectedIds.size})
                  </Button>
                )}
                {pagination.total > 0 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-muted-foreground hover:text-amber-700"
                    disabled={excluding}
                    onClick={() =>
                      setExcludeConfirm({
                        action: "exclude",
                        mode: "filtered",
                        count: pagination.total,
                      })
                    }
                  >
                    Exclude Matching Filters ({pagination.total})
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Review Table */}
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 w-10">Sel</th>
                  <th className="px-3 py-2 w-28">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("sku")}
                      className="flex items-center gap-1 hover:text-foreground cursor-pointer"
                    >
                      SKU <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 w-36">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("brandName")}
                      className="flex items-center gap-1 hover:text-foreground cursor-pointer"
                    >
                      Brand <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2">Pricing App Name</th>
                  <th className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSort("currentBcName")}
                      className="flex items-center gap-1 hover:text-foreground cursor-pointer"
                    >
                      Current BigCommerce Name <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2 w-36">Size Desc / Interpreted</th>
                  <th className="px-3 py-2">Proposed Name</th>
                  <th className="px-3 py-2 w-32">Status</th>
                  <th className="px-3 py-2 w-36">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-12 text-center text-muted-foreground"
                    >
                      Loading size sync preview...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-12 text-center text-muted-foreground"
                    >
                      No items match the current filters.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => {
                    const isChecked = selectedIds.has(item.id);
                    const proposedDisplay =
                      editedProposed[item.id] ?? item.proposedName;

                    return (
                      <tr
                        key={item.id}
                        className={`hover:bg-surface-muted/40 ${
                          isChecked ? "bg-primary/10" : ""
                        } ${item.isExcluded ? "opacity-60" : ""}`}
                      >
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            disabled={applying}
                            checked={isChecked}
                            onClick={(e) =>
                              handleRowCheckboxClick(idx, item.id, e.shiftKey)
                            }
                            onChange={() => {}}
                            className="cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {item.sku}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[150px] truncate">
                          {item.brandName || "—"}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground max-w-[180px] truncate">
                          {item.pricingProductName || "—"}
                        </td>
                        <td className="px-3 py-2 max-w-[240px]">
                          <div className="font-medium break-words">
                            {item.currentBcName || "—"}
                          </div>
                          {item.bcProductId && (
                            <div className="text-[10px] font-mono text-muted-foreground">
                              BC #{item.bcProductId}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-mono font-medium">
                            {item.sizeDesc || "—"}
                          </div>
                          {item.interpretedSize &&
                            item.interpretedSize !== item.sizeDesc && (
                              <div className="text-[11px] text-primary font-medium">
                                &rarr; {item.interpretedSize}
                              </div>
                            )}
                        </td>
                        <td className="px-3 py-2 max-w-[260px]">
                          {item.matchStatus === "MANUAL_REVIEW" ? (
                            <input
                              value={proposedDisplay}
                              onChange={(e) =>
                                setEditedProposed((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="h-7 w-full rounded border border-border bg-background px-2 text-xs"
                            />
                          ) : (
                            <span
                              className={
                                item.matchStatus === "READY_TO_UPDATE"
                                  ? "font-medium text-primary break-words"
                                  : "text-muted-foreground break-words"
                              }
                            >
                              {item.proposedName || "—"}
                            </span>
                          )}
                          {item.errorMessage && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                              {item.errorMessage}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">{getStatusBadge(item)}</td>
                        <td className="px-3 py-2">
                          {item.matchStatus === "MANUAL_REVIEW" &&
                            item.applyStatus !== "SUCCESS" && (
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant={
                                    item.reviewDecision === "APPROVED"
                                      ? "default"
                                      : "outline"
                                  }
                                  className="h-6 px-2 text-[11px]"
                                  onClick={() =>
                                    void handleDecision(
                                      item.id,
                                      "APPROVED",
                                      proposedDisplay
                                    )
                                  }
                                  title="Approve proposed name"
                                >
                                  <Check className="h-3 w-3" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant={
                                    item.reviewDecision === "REJECTED"
                                      ? "destructive"
                                      : "ghost"
                                  }
                                  className="h-6 px-2 text-[11px]"
                                  onClick={() =>
                                    void handleDecision(item.id, "REJECTED")
                                  }
                                  title="Leave existing name unchanged"
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </div>
                            )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Pagination */}
      {activeRun && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {pagination.page} of {pagination.totalPages} (
            {formatNumber(pagination.total)} matching items)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
      {/* Exclude / Restore Confirmation Modal */}
      {excludeConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-5 shadow-xl space-y-3 text-xs">
            <h3 className="text-sm font-semibold">
              {excludeConfirm.action === "exclude"
                ? "Remove Products from Size Sync"
                : "Restore Products to Size Sync"}
            </h3>
            <p className="text-muted-foreground">
              {excludeConfirm.action === "exclude" ? (
                <>
                  You are about to exclude{" "}
                  <strong>{formatNumber(excludeConfirm.count)}</strong>{" "}
                  product(s) from this Size Sync run.{" "}
                  <strong>
                    No products will be deleted from BigCommerce
                  </strong>{" "}
                  — they will simply be hidden from this sync run and skipped
                  during Apply. You can restore them anytime from the Excluded
                  filter.
                </>
              ) : (
                <>
                  Restore <strong>{formatNumber(excludeConfirm.count)}</strong>{" "}
                  excluded product(s) back to the active Size Sync list?
                </>
              )}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={excluding}
                onClick={() => setExcludeConfirm(null)}
              >
                Cancel
              </Button>
              <Button
                variant={excludeConfirm.action === "exclude" ? "destructive" : "default"}
                size="sm"
                disabled={excluding}
                onClick={() => void handleExecuteExclude()}
              >
                {excluding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {excludeConfirm.action === "exclude"
                  ? "Confirm Remove from Sync"
                  : "Confirm Restore"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <Card>
      <CardContent className="p-3">
        <div className="text-[11px] text-muted-foreground truncate">
          {label}
        </div>
        <div className={`text-lg font-semibold mt-0.5 ${tone ?? ""}`}>
          {formatNumber(value)}
        </div>
      </CardContent>
    </Card>
  );
}
