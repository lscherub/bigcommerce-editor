"use client";

import * as React from "react";
import {
  Search,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime, formatNumber } from "@/lib/utils";

interface EditHistoryRecord {
  id: string;
  bcProductId: number;
  bcVariantId: number | null;
  sku: string;
  productName: string;
  entityType: string;
  fieldName: string;
  previousValue: string | null;
  newValue: string | null;
  status: string;
  errorMessage: string | null;
  createdAt: string;
}

interface JobRecord {
  id: string;
  status: string;
  totalItems: number;
  processedItems: number;
  succeededItems: number;
  failedItems: number;
  createdAt: string;
  completedAt: string | null;
  jobType?: string;
  items: Array<{
    id: string;
    bcProductId: number;
    sku: string;
    targetName: string;
    errorMessage: string | null;
  }>;
}

export default function HistoryPage() {
  const [tab, setTab] = React.useState<"edits" | "jobs">("edits");
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);

  const [loading, setLoading] = React.useState(true);
  const [retryingJobId, setRetryingJobId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<{
    edits: EditHistoryRecord[];
    pagination: { page: number; total: number; totalPages: number };
    productJobs: JobRecord[];
    imageJobs: JobRecord[];
  } | null>(null);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadHistory = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        status: statusFilter,
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      const res = await fetch(`/api/history?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load history");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load history");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, debouncedSearch]);

  React.useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleRetryProductJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    setError(null);
    try {
      const retryRes = await fetch(`/api/jobs/${jobId}/retry`, {
        method: "POST",
      });
      const retryJson = await retryRes.json();
      if (!retryRes.ok) throw new Error(retryJson.error || "Retry failed");

      let hasMore = true;
      while (hasMore) {
        const procRes = await fetch(`/api/jobs/${jobId}/process`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ batchSize: 5 }),
        });
        const procJson = await procRes.json();
        if (!procRes.ok) {
          throw new Error(procJson.error || "Job processing failed");
        }
        hasMore = Boolean(procJson.hasMore);
      }

      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setRetryingJobId(null);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Update History &amp; Background Jobs
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Audit trail of every field change and bulk job, with one-click
            retry for failed product updates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={tab === "edits" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("edits")}
          >
            Field Edit Log
          </Button>
          <Button
            variant={tab === "jobs" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("jobs")}
          >
            Bulk Jobs (
            {(data?.productJobs.length ?? 0) + (data?.imageJobs.length ?? 0)})
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadHistory()}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {tab === "edits" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU, product, field, or ID..."
                className="h-8 w-64 rounded-md border border-border bg-surface pl-8 pr-3 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-md border border-border bg-surface px-2.5 text-xs"
            >
              <option value="all">All Statuses</option>
              <option value="SUCCESS">Succeeded</option>
              <option value="FAILED">Failed</option>
            </select>
          </div>

          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Timestamp</th>
                      <th className="px-3 py-2">Target</th>
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Previous</th>
                      <th className="px-3 py-2">New Value</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {data && data.edits.length > 0 ? (
                      data.edits.map((e) => (
                        <tr key={e.id} className="hover:bg-surface-muted/40">
                          <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                            {formatDateTime(e.createdAt)}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium truncate max-w-[220px]">
                              #{e.bcProductId}{" "}
                              {e.productName || e.sku || e.entityType}
                            </div>
                            {e.sku && (
                              <div className="text-[11px] font-mono text-muted-foreground">
                                {e.sku}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 font-mono">{e.fieldName}</td>
                          <td className="px-3 py-2 font-mono text-muted-foreground max-w-[160px] truncate">
                            {e.previousValue ?? "—"}
                          </td>
                          <td className="px-3 py-2 font-mono max-w-[160px] truncate">
                            {e.newValue ?? "—"}
                          </td>
                          <td className="px-3 py-2">
                            <Badge
                              variant={
                                e.status === "SUCCESS"
                                  ? "success"
                                  : "destructive"
                              }
                              title={e.errorMessage ?? undefined}
                            >
                              {e.status === "SUCCESS" ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <XCircle className="h-3 w-3" />
                              )}
                              {e.status}
                            </Badge>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-10 text-center text-muted-foreground"
                        >
                          {loading
                            ? "Loading edit history..."
                            : "No edit history records found."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {data && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                Page {data.pagination.page} of {data.pagination.totalPages} (
                {formatNumber(data.pagination.total)} records)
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
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Product Update Jobs */}
          <Card>
            <CardHeader>
              <CardTitle>Bulk Product Update Jobs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {data?.productJobs.length ? (
                data.productJobs.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-md border border-border p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">
                          {j.succeededItems}/{j.totalItems} succeeded
                          {j.failedItems > 0 && (
                            <span className="text-red-600 dark:text-red-400 ml-1">
                              ({j.failedItems} failed)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTime(j.createdAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            j.status === "COMPLETED"
                              ? "success"
                              : j.status === "FAILED" ||
                                  j.status === "PARTIAL_FAILURE"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {j.status}
                        </Badge>
                        {j.failedItems > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2"
                            disabled={retryingJobId === j.id}
                            onClick={() => void handleRetryProductJob(j.id)}
                          >
                            {retryingJobId === j.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Retry Failed
                          </Button>
                        )}
                      </div>
                    </div>
                    {j.items.length > 0 && (
                      <div className="rounded bg-red-500/5 border border-red-500/20 p-2 space-y-1 text-[11px]">
                        {j.items.map((it) => (
                          <div key={it.id} className="truncate">
                            <strong>#{it.bcProductId}</strong> {it.targetName}:{" "}
                            <span className="text-red-600 dark:text-red-400">
                              {it.errorMessage}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground py-6 text-center">
                  No bulk product update jobs yet.
                </p>
              )}
            </CardContent>
          </Card>

          {/* Image Upload Jobs */}
          <Card>
            <CardHeader>
              <CardTitle>Bulk Image Upload Jobs</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              {data?.imageJobs.length ? (
                data.imageJobs.map((j) => (
                  <div
                    key={j.id}
                    className="rounded-md border border-border p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">
                          {j.succeededItems}/{j.totalItems} uploaded
                          {j.failedItems > 0 && (
                            <span className="text-red-600 dark:text-red-400 ml-1">
                              ({j.failedItems} failed)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatDateTime(j.createdAt)}
                        </div>
                      </div>
                      <Badge
                        variant={
                          j.status === "COMPLETED"
                            ? "success"
                            : j.status === "FAILED" ||
                                j.status === "PARTIAL_FAILURE"
                              ? "destructive"
                              : "warning"
                        }
                      >
                        {j.status}
                      </Badge>
                    </div>
                    {j.items.length > 0 && (
                      <div className="rounded bg-red-500/5 border border-red-500/20 p-2 space-y-1 text-[11px]">
                        {j.items.map((it) => (
                          <div key={it.id} className="truncate">
                            <strong>#{it.bcProductId}</strong> {it.targetName}:{" "}
                            <span className="text-red-600 dark:text-red-400">
                              {it.errorMessage}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-muted-foreground py-6 text-center">
                  No bulk image upload jobs yet.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
