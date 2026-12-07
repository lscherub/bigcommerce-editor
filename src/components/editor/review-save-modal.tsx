"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  X,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FIELD_MAP_BY_GRID_KEY } from "@/lib/bigcommerce/field-map";
import type { GridRow, PendingEditMap } from "./types";

interface ConflictInfo {
  bcProductId: number;
  expectedDateModified: string | null;
  liveDateModified: string | null;
  productName: string;
}

interface JobItemStatus {
  id: string;
  bcProductId: number;
  bcVariantId: number | null;
  sku: string;
  targetName: string;
  status: string;
  errorMessage?: string | null;
}

interface ReviewSaveModalProps {
  open: boolean;
  onClose: () => void;
  pendingEdits: PendingEditMap;
  rowsByKey: Map<string, GridRow>;
  onSuccessRows: (succeededRowKeys: string[]) => void;
}

export function ReviewSaveModal({
  open,
  onClose,
  pendingEdits,
  rowsByKey,
  onSuccessRows,
}: ReviewSaveModalProps) {
  const [checkingConflicts, setCheckingConflicts] = React.useState(false);
  const [conflicts, setConflicts] = React.useState<ConflictInfo[]>([]);
  const [skipConflicting, setSkipConflicting] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [jobProgress, setJobProgress] = React.useState<{
    total: number;
    processed: number;
    succeeded: number;
    failed: number;
    status: string;
    items: JobItemStatus[];
  } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const modifiedEntries = React.useMemo(() => {
    return Object.entries(pendingEdits)
      .filter(([, fields]) => Object.keys(fields).length > 0)
      .map(([rowKey, fields]) => {
        const row = rowsByKey.get(rowKey);
        return {
          rowKey,
          row,
          fields,
        };
      });
  }, [pendingEdits, rowsByKey]);

  const buildBatchPayload = React.useCallback(() => {
    return modifiedEntries.map(({ rowKey, row, fields }) => {
      const changes: Record<string, unknown> = {};
      const previousValues: Record<string, unknown> = {};
      for (const [k, diff] of Object.entries(fields)) {
        changes[k] = diff.newValue;
        previousValues[k] = diff.oldValue;
      }
      const fallbackId = Number.parseInt(rowKey.split("-")[1] ?? "0", 10);
      return {
        bcProductId: row?.bcProductId ?? fallbackId,
        bcVariantId: row?.bcVariantId ?? null,
        sku: row?.sku ?? "",
        targetName: row
          ? row.entityType === "variant"
            ? `${row.name} (${row.optionSummary})`
            : row.name
          : rowKey,
        expectedDateModified: row?.bcDateModified ?? null,
        changes,
        previousValues,
      };
    });
  }, [modifiedEntries]);

  React.useEffect(() => {
    if (!open || modifiedEntries.length === 0) return;
    setError(null);
    setJobId(null);
    setJobProgress(null);
    setConflicts([]);

    let cancelled = false;
    (async () => {
      setCheckingConflicts(true);
      try {
        const res = await fetch("/api/products/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dryRun: true,
            items: buildBatchPayload(),
          }),
        });
        const json = await res.json();
        if (!cancelled) {
          if (!res.ok) {
            setError(json.error || "Failed to validate changes");
          } else {
            setConflicts(json.conflicts ?? []);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Conflict check failed"
          );
        }
      } finally {
        if (!cancelled) setCheckingConflicts(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, modifiedEntries.length, buildBatchPayload]);

  const runJobLoop = async (activeJobId: string) => {
    let hasMore = true;
    while (hasMore) {
      const procRes = await fetch(`/api/jobs/${activeJobId}/process`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchSize: 5 }),
      });
      const procJson = await procRes.json();
      if (!procRes.ok) {
        throw new Error(procJson.error || "Failed processing job batch");
      }

      const job = procJson.job;
      setJobProgress({
        total: job.totalItems,
        processed: job.processedItems,
        succeeded: job.succeededItems,
        failed: job.failedItems,
        status: job.status,
        items: job.items,
      });

      hasMore = Boolean(procJson.hasMore);
    }
  };

  const handleConfirmSave = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/products/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dryRun: false,
          skipConflicting,
          items: buildBatchPayload(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to enqueue update job");
      }

      setJobId(json.jobId);
      setJobProgress({
        total: json.totalItems,
        processed: 0,
        succeeded: 0,
        failed: 0,
        status: "RUNNING",
        items: json.items ?? [],
      });

      await runJobLoop(json.jobId);

      // Clear succeeded rows from pending edits while preserving any failed rows
      setJobProgress((current) => {
        if (current) {
          const succeededKeys = current.items
            .filter((i) => i.status === "SUCCESS")
            .map((i) =>
              i.bcVariantId ? `v-${i.bcVariantId}` : `p-${i.bcProductId}`
            );
          if (succeededKeys.length > 0) {
            onSuccessRows(succeededKeys);
          }
        }
        return current;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!jobId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/retry`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Retry failed");
      }
      await runJobLoop(jobId);
      setJobProgress((current) => {
        if (current) {
          const succeededKeys = current.items
            .filter((i) => i.status === "SUCCESS")
            .map((i) =>
              i.bcVariantId ? `v-${i.bcVariantId}` : `p-${i.bcProductId}`
            );
          if (succeededKeys.length > 0) {
            onSuccessRows(succeededKeys);
          }
        }
        return current;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-surface shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">
              Review &amp; Save Changes to BigCommerce
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Only modified fields will be sent to the BigCommerce API.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            disabled={submitting}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {checkingConflicts && (
            <div className="flex items-center gap-2 rounded-md border border-border bg-surface-muted p-3">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>
                Checking live BigCommerce timestamps for external conflicts...
              </span>
            </div>
          )}

          {conflicts.length > 0 && !jobProgress && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />
                {conflicts.length} product(s) were modified in BigCommerce after
                your last sync
              </div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {conflicts.map((c) => (
                  <li key={c.bcProductId}>
                    <strong>#{c.bcProductId}</strong> ({c.productName})
                  </li>
                ))}
              </ul>
              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={skipConflicting}
                  onChange={(e) => setSkipConflicting(e.target.checked)}
                />
                <span>
                  Skip conflicting products (recommended to avoid overwriting
                  external edits)
                </span>
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          {jobProgress ? (
            <div className="space-y-3">
              <div className="rounded-md border border-border bg-surface-muted p-3 space-y-2">
                <div className="flex items-center justify-between font-medium">
                  <span>Job Status: {jobProgress.status}</span>
                  <span>
                    {jobProgress.processed} / {jobProgress.total} processed (
                    {jobProgress.succeeded} succeeded, {jobProgress.failed}{" "}
                    failed)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-primary transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (jobProgress.processed / Math.max(1, jobProgress.total)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>

              <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-surface-muted text-left text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Target</th>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {jobProgress.items.map((item) => (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-medium">
                          #{item.bcProductId}{" "}
                          {item.bcVariantId ? `(Var ${item.bcVariantId})` : ""}{" "}
                          — {item.targetName}
                        </td>
                        <td className="px-3 py-2 font-mono">{item.sku || "—"}</td>
                        <td className="px-3 py-2">
                          <Badge
                            variant={
                              item.status === "SUCCESS"
                                ? "success"
                                : item.status === "FAILED"
                                  ? "destructive"
                                  : "warning"
                            }
                          >
                            {item.status === "SUCCESS" && (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            {item.status === "FAILED" && (
                              <XCircle className="h-3 w-3" />
                            )}
                            {item.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-red-600 dark:text-red-400">
                          {item.errorMessage ?? "Saved"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="border border-border rounded-md overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-surface-muted text-left text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Product / Variant</th>
                    <th className="px-3 py-2">Field</th>
                    <th className="px-3 py-2">Previous</th>
                    <th className="px-3 py-2">New Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {modifiedEntries.flatMap(({ rowKey, row, fields }) =>
                    Object.entries(fields).map(([fieldKey, diff]) => (
                      <tr key={`${rowKey}-${fieldKey}`}>
                        <td className="px-3 py-1.5 font-medium">
                          <span className="font-mono text-muted-foreground mr-1.5">
                            #{row?.bcProductId}
                          </span>
                          {row?.name ?? rowKey}
                          {row?.entityType === "variant" && (
                            <Badge variant="primary" className="ml-1.5">
                              {row.optionSummary || `Variant ${row.bcVariantId}`}
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          {FIELD_MAP_BY_GRID_KEY.get(fieldKey)?.label ??
                            fieldKey}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-muted-foreground max-w-[180px] truncate">
                          {String(diff.oldValue ?? "—")}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-primary font-medium max-w-[180px] truncate">
                          {String(diff.newValue ?? "")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3">
          <div className="text-[11px] text-muted-foreground">
            {modifiedEntries.length} row(s) with pending changes
          </div>
          <div className="flex items-center gap-2">
            {jobProgress && jobProgress.failed > 0 && !submitting && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleRetryFailed()}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Failed ({jobProgress.failed})
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
            >
              {jobProgress ? "Close" : "Cancel"}
            </Button>
            {!jobProgress && (
              <Button
                size="sm"
                onClick={() => void handleConfirmSave()}
                disabled={
                  submitting ||
                  checkingConflicts ||
                  modifiedEntries.length === 0
                }
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save to BigCommerce
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
