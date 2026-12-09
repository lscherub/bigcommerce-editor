"use client";

import * as React from "react";
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Star,
  Search,
  X,
  RotateCcw,
  Trash2,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ImageStudioModal,
  type ImageStudioSaveResult,
  type ImageStudioTarget,
} from "@/components/image-studio/image-studio-modal";
import {
  convertImageFile,
  extractDroppedImages,
  extractPastedImages,
  isSupportedImageFile,
  loadImageProcessingSettings,
} from "@/lib/image-processing/convert";

interface MatchedProduct {
  bcProductId: number;
  name: string;
  sku: string;
  thumbnailUrl: string | null;
}

interface BulkFileItem {
  id: string;
  file: File;
  originalFile?: File;
  originalFilename: string;
  outputFormat?: string;
  previewUrl: string;
  hash: string;
  matchStatus: "EXACT" | "PREFIX" | "AMBIGUOUS" | "UNMATCHED" | "MANUAL";
  assignedProduct: MatchedProduct | null;
  candidates: MatchedProduct[];
  isBatchDuplicate: boolean;
  isStoreDuplicate: boolean;
  skip: boolean;
  isThumbnail: boolean;
  sortOrder: number;
  uploadStatus?: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED";
  jobItemId?: string;
  uploadError?: string | null;
}

async function computeSha256(file: File): Promise<string> {
  try {
    const buf = await file.arrayBuffer();
    const hashBuf = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return `${file.name}-${file.size}`;
  }
}

export function BulkImporter() {
  const [items, setItems] = React.useState<BulkFileItem[]>([]);
  const [filterTab, setFilterTab] = React.useState<
    "all" | "matched" | "review" | "duplicates"
  >("all");
  const [matching, setMatching] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [jobId, setJobId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Manual product assignment modal
  const [assignTargetId, setAssignTargetId] = React.useState<string | null>(
    null
  );
  const [productSearch, setProductSearch] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<MatchedProduct[]>(
    []
  );
  const [studioState, setStudioState] = React.useState<{
    itemId: string;
    target: ImageStudioTarget;
  } | null>(null);

  React.useEffect(() => {
    if (!assignTargetId) return;
    const t = setTimeout(async () => {
      const params = new URLSearchParams({ page: "1", pageSize: "20" });
      if (productSearch.trim()) params.set("search", productSearch.trim());
      const res = await fetch(`/api/products?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setSearchResults(
          (json.items ?? []).map(
            (p: {
              bcProductId: number;
              name: string;
              sku: string;
              images?: Array<{ urlTiny: string }>;
            }) => ({
              bcProductId: p.bcProductId,
              name: p.name,
              sku: p.sku,
              thumbnailUrl: p.images?.[0]?.urlTiny ?? null,
            })
          )
        );
      }
    }, 200);
    return () => clearTimeout(t);
  }, [assignTargetId, productSearch]);

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const valid = Array.from(fileList).filter((f) => isSupportedImageFile(f));
    if (valid.length === 0) {
      setError("No supported image files found (JPEG, PNG, WebP, GIF, AVIF).");
      return;
    }

    setMatching(true);
    setError(null);
    setJobId(null);

    try {
      const settings = await loadImageProcessingSettings();
      const seenHashes = new Set(items.map((i) => i.hash));
      const prepared: BulkFileItem[] = [];
      const warnings: string[] = [];

      for (const rawFile of valid) {
        const hash = await computeSha256(rawFile);
        const isBatchDuplicate = seenHashes.has(hash);
        seenHashes.add(hash);

        let finalFile = rawFile;
        let outputFormat: string | undefined;
        try {
          const converted = await convertImageFile(rawFile, settings);
          finalFile = converted.file;
          outputFormat = converted.outputFormat;
          if (converted.warning) warnings.push(converted.warning);
        } catch (convErr) {
          warnings.push(
            convErr instanceof Error
              ? convErr.message
              : `Conversion skipped for ${rawFile.name}`
          );
        }

        prepared.push({
          id: `${rawFile.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file: finalFile,
          originalFile: settings.preserveOriginalFiles ? rawFile : undefined,
          originalFilename: rawFile.name,
          outputFormat,
          previewUrl: URL.createObjectURL(finalFile),
          hash,
          matchStatus: "UNMATCHED",
          assignedProduct: null,
          candidates: [],
          isBatchDuplicate,
          isStoreDuplicate: false,
          skip: isBatchDuplicate,
          isThumbnail: false,
          sortOrder: 0,
        });
      }

      if (warnings.length > 0) {
        setError(warnings.slice(0, 3).join(" "));
      }

      // Match against BigCommerce catalog cache in chunks of 250 using originalFilename
      const matchMap = new Map<
        string,
        {
          status: "EXACT" | "PREFIX" | "AMBIGUOUS" | "UNMATCHED";
          assignedProduct: MatchedProduct | null;
          candidates: MatchedProduct[];
          isDuplicateInStore: boolean;
        }
      >();

      for (let i = 0; i < prepared.length; i += 250) {
        const chunk = prepared.slice(i, i + 250);
        const res = await fetch("/api/bulk-import/match", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            files: chunk.map((c) => ({
              id: c.id,
              filename: c.originalFilename,
              hash: c.hash,
            })),
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "SKU matching failed");
        for (const r of json.results ?? []) {
          matchMap.set(r.id, r);
        }
      }

      const merged = prepared.map((item) => {
        const m = matchMap.get(item.id);
        if (!m) return item;
        const isStoreDup = Boolean(m.isDuplicateInStore);
        return {
          ...item,
          matchStatus: m.status,
          assignedProduct: m.assignedProduct,
          candidates: m.candidates ?? [],
          isStoreDuplicate: isStoreDup,
          skip: item.isBatchDuplicate || isStoreDup || !m.assignedProduct,
        };
      });

      // Auto-assign sortOrder per product
      const allItems = [...items, ...merged];
      const countByProduct = new Map<number, number>();
      const finalItems = allItems.map((it) => {
        if (!it.assignedProduct || it.skip) return it;
        const idx = countByProduct.get(it.assignedProduct.bcProductId) ?? 0;
        countByProduct.set(it.assignedProduct.bcProductId, idx + 1);
        return {
          ...it,
          sortOrder: idx,
          isThumbnail: idx === 0 ? it.isThumbnail : false,
        };
      });

      setItems(finalItems);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process files");
    } finally {
      setMatching(false);
    }
  };

  const uploadBatchItems = async (
    activeJobId: string,
    targets: BulkFileItem[]
  ) => {
    let cursor = 0;
    const concurrency = 2;

    const worker = async () => {
      while (cursor < targets.length) {
        const idx = cursor++;
        const item = targets[idx];
        if (!item.assignedProduct || !item.jobItemId) continue;

        setItems((prev) =>
          prev.map((p) =>
            p.id === item.id ? { ...p, uploadStatus: "RUNNING" } : p
          )
        );

        const fd = new FormData();
        fd.append("jobId", activeJobId);
        fd.append("itemId", item.jobItemId);
        fd.append("productId", String(item.assignedProduct.bcProductId));
        fd.append("isThumbnail", String(item.isThumbnail));
        fd.append("sortOrder", String(item.sortOrder));
        fd.append("imageHash", item.hash);
        fd.append("originalFilename", item.originalFilename);
        if (item.outputFormat) {
          fd.append("outputFormat", item.outputFormat);
        }
        fd.append("file", item.file);

        try {
          const res = await fetch("/api/bulk-import/upload-item", {
            method: "POST",
            body: fd,
          });
          const json = await res.json();
          const status =
            res.ok && json.item?.status === "SUCCESS" ? "SUCCESS" : "FAILED";
          const errMsg = json.item?.errorMessage ?? json.error ?? null;

          setItems((prev) =>
            prev.map((p) =>
              p.id === item.id
                ? { ...p, uploadStatus: status, uploadError: errMsg }
                : p
            )
          );
        } catch (err) {
          setItems((prev) =>
            prev.map((p) =>
              p.id === item.id
                ? {
                    ...p,
                    uploadStatus: "FAILED",
                    uploadError:
                      err instanceof Error ? err.message : "Network error",
                  }
                : p
            )
          );
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, targets.length) }, () =>
        worker()
      )
    );
  };

  const handleStartUpload = async () => {
    const ready = items.filter((i) => !i.skip && i.assignedProduct);
    if (ready.length === 0) return;

    setUploading(true);
    setError(null);
    try {
      const res = await fetch("/api/bulk-import/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: ready.map((r) => ({
            clientFileId: r.id,
            bcProductId: r.assignedProduct!.bcProductId,
            sku: r.assignedProduct!.sku,
            targetName: r.assignedProduct!.name,
            filename: r.file.name,
            isThumbnail: r.isThumbnail,
            sortOrder: r.sortOrder,
            imageHash: r.hash,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to start upload job");

      const createdJob = json.job;
      setJobId(createdJob.id);

      const jobItemByClientId = new Map<string, string>();
      for (const ji of createdJob.items ?? []) {
        const cId = ji.requestJson?.clientFileId;
        if (cId) jobItemByClientId.set(cId, ji.id);
      }

      const enriched = ready.map((r) => ({
        ...r,
        jobItemId: jobItemByClientId.get(r.id),
        uploadStatus: "PENDING" as const,
      }));

      setItems((prev) =>
        prev.map((p) => {
          const match = enriched.find((e) => e.id === p.id);
          return match ?? p;
        })
      );

      await uploadBatchItems(createdJob.id, enriched);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!jobId) return;
    const failed = items.filter((i) => i.uploadStatus === "FAILED");
    if (failed.length === 0) return;

    setUploading(true);
    setError(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/retry`, { method: "POST" });
      if (!res.ok) {
        const j = await res.json();
        throw new Error(j.error || "Retry failed");
      }
      await uploadBatchItems(jobId, failed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed");
    } finally {
      setUploading(false);
    }
  };

  const stats = React.useMemo(() => {
    const matched = items.filter((i) => i.assignedProduct && !i.skip).length;
    const review = items.filter(
      (i) =>
        !i.assignedProduct ||
        i.matchStatus === "AMBIGUOUS" ||
        i.matchStatus === "UNMATCHED"
    ).length;
    const duplicates = items.filter(
      (i) => i.isBatchDuplicate || i.isStoreDuplicate
    ).length;
    const succeeded = items.filter((i) => i.uploadStatus === "SUCCESS").length;
    const failed = items.filter((i) => i.uploadStatus === "FAILED").length;
    return { matched, review, duplicates, succeeded, failed };
  }, [items]);

  const filteredItems = React.useMemo(() => {
    if (filterTab === "matched") {
      return items.filter((i) => i.assignedProduct && !i.skip);
    }
    if (filterTab === "review") {
      return items.filter(
        (i) =>
          !i.assignedProduct ||
          i.matchStatus === "AMBIGUOUS" ||
          i.matchStatus === "UNMATCHED"
      );
    }
    if (filterTab === "duplicates") {
      return items.filter((i) => i.isBatchDuplicate || i.isStoreDuplicate);
    }
    return items;
  }, [items, filterTab]);

  return (
    <div
      className="p-6 max-w-7xl mx-auto space-y-5"
      onPaste={(e) => {
        void extractPastedImages(e.clipboardData).then(({ files, errors }) => {
          if (errors.length > 0) setError(errors.join(" "));
          if (files.length > 0) void handleFilesSelected(files);
        });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Bulk Image Import (SKU Matcher)
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Drop hundreds of supplier images (e.g.{" "}
            <code className="font-mono">06795300286.jpg</code>,{" "}
            <code className="font-mono">07852200456-front.jpg</code>) to match
            by SKU, review duplicates, and upload to BigCommerce.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={uploading}
              onClick={() => {
                items.forEach((i) => URL.revokeObjectURL(i.previewUrl));
                setItems([]);
                setJobId(null);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </Button>
          )}
          {stats.failed > 0 && !uploading && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleRetryFailed()}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Retry Failed ({stats.failed})
            </Button>
          )}
          <Button
            size="sm"
            disabled={uploading || matching || stats.matched === 0}
            onClick={() => void handleStartUpload()}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" />
            )}
            Upload {stats.matched} Matched Image(s)
          </Button>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          void extractDroppedImages(e.dataTransfer).then(({ files, errors }) => {
            if (errors.length > 0) setError(errors.join(" "));
            if (files.length > 0) void handleFilesSelected(files);
          });
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
          dragActive
            ? "border-primary bg-primary/5"
            : "border-border hover:border-border-strong bg-surface"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFilesSelected(e.target.files);
            }
            e.target.value = "";
          }}
        />
        {matching ? (
          <div className="flex items-center justify-center gap-2 text-xs font-medium">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            Hashing &amp; matching filenames against BigCommerce SKUs...
          </div>
        ) : (
          <>
            <UploadCloud className="h-7 w-7 mx-auto text-primary mb-1.5" />
            <p className="text-xs font-medium">
              Drag &amp; drop hundreds of product images here, or click to
              browse
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Filenames are automatically matched against Product &amp; Variant
              SKUs, UPCs, and GTINs.
            </p>
          </>
        )}
      </div>

      {error && (
        <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-400">
          {error}
        </div>
      )}

      {/* Filter Tabs & Progress */}
      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: "all", label: `All (${items.length})` },
                  { id: "matched", label: `Ready (${stats.matched})` },
                  { id: "review", label: `Needs Review (${stats.review})` },
                  {
                    id: "duplicates",
                    label: `Duplicates (${stats.duplicates})`,
                  },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  variant={filterTab === tab.id ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilterTab(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>

            {jobId && (
              <div className="text-xs text-muted-foreground">
                Uploaded:{" "}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {stats.succeeded}
                </strong>{" "}
                &middot; Failed:{" "}
                <strong className="text-red-600 dark:text-red-400">
                  {stats.failed}
                </strong>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 w-14">Preview</th>
                  <th className="px-3 py-2">Filename</th>
                  <th className="px-3 py-2">Match</th>
                  <th className="px-3 py-2">Assigned Product</th>
                  <th className="px-3 py-2 w-24">Primary</th>
                  <th className="px-3 py-2 w-20">Order</th>
                  <th className="px-3 py-2 w-20">Include</th>
                  <th className="px-3 py-2 w-28">Upload</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-muted/40">
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-1.5">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-9 w-9 rounded border border-border object-cover bg-white"
                        />
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() =>
                            setStudioState({
                              itemId: item.id,
                              target: {
                                mode: "new",
                                filename: item.originalFilename || item.file.name,
                                file: item.originalFile || item.file,
                              },
                            })
                          }
                          title="Edit in Image Studio"
                          className="rounded p-1 text-muted-foreground hover:text-primary hover:bg-surface-muted cursor-pointer"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-1.5 font-mono max-w-[200px] truncate">
                      {item.file.name}
                      {(item.isBatchDuplicate || item.isStoreDuplicate) && (
                        <Badge variant="warning" className="ml-1.5">
                          {item.isStoreDuplicate
                            ? "Exists in Store"
                            : "Duplicate File"}
                        </Badge>
                      )}
                    </td>
                    <td className="px-3 py-1.5">
                      <Badge
                        variant={
                          item.matchStatus === "EXACT" ||
                          item.matchStatus === "MANUAL"
                            ? "success"
                            : item.matchStatus === "PREFIX"
                              ? "primary"
                              : item.matchStatus === "AMBIGUOUS"
                                ? "warning"
                                : "destructive"
                        }
                      >
                        {item.matchStatus}
                      </Badge>
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        {item.assignedProduct ? (
                          <div className="min-w-0">
                            <div className="font-medium truncate max-w-[220px]">
                              {item.assignedProduct.name}
                            </div>
                            <div className="text-[11px] font-mono text-muted-foreground">
                              #{item.assignedProduct.bcProductId} &middot;{" "}
                              {item.assignedProduct.sku}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground italic">
                            Unassigned
                          </span>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-6 px-2 text-[11px]"
                          disabled={uploading}
                          onClick={() => {
                            setAssignTargetId(item.id);
                            setProductSearch("");
                          }}
                        >
                          {item.assignedProduct ? "Change" : "Assign"}
                        </Button>
                      </div>
                    </td>
                    <td className="px-3 py-1.5">
                      <button
                        type="button"
                        disabled={uploading || !item.assignedProduct}
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((p) =>
                              p.id === item.id
                                ? { ...p, isThumbnail: !p.isThumbnail }
                                : p
                            )
                          )
                        }
                        className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] border cursor-pointer ${
                          item.isThumbnail
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border text-muted-foreground"
                        }`}
                      >
                        <Star className="h-3 w-3" />
                        {item.isThumbnail ? "Primary" : "No"}
                      </button>
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="number"
                        min={0}
                        disabled={uploading}
                        value={item.sortOrder}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((p) =>
                              p.id === item.id
                                ? {
                                    ...p,
                                    sortOrder: Number(e.target.value) || 0,
                                  }
                                : p
                            )
                          )
                        }
                        className="h-7 w-14 rounded border border-border bg-background px-1.5 text-xs font-mono"
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      <input
                        type="checkbox"
                        disabled={uploading || !item.assignedProduct}
                        checked={!item.skip}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((p) =>
                              p.id === item.id
                                ? { ...p, skip: !e.target.checked }
                                : p
                            )
                          )
                        }
                      />
                    </td>
                    <td className="px-3 py-1.5">
                      {item.uploadStatus === "SUCCESS" && (
                        <Badge variant="success">
                          <CheckCircle2 className="h-3 w-3" /> Uploaded
                        </Badge>
                      )}
                      {item.uploadStatus === "RUNNING" && (
                        <Badge variant="primary">
                          <Loader2 className="h-3 w-3 animate-spin" /> Uploading
                        </Badge>
                      )}
                      {item.uploadStatus === "FAILED" && (
                        <Badge
                          variant="destructive"
                          title={item.uploadError ?? "Failed"}
                        >
                          <XCircle className="h-3 w-3" /> Failed
                        </Badge>
                      )}
                      {!item.uploadStatus && item.skip && (
                        <Badge variant="default">
                          <AlertTriangle className="h-3 w-3" /> Skipped
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual Product Reassignment Modal */}
      {assignTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-4 space-y-3 text-xs shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Assign Image to Product</h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setAssignTargetId(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Search by SKU, product name, or ID..."
                className="h-8 w-full rounded border border-border bg-background pl-8 pr-3 text-xs"
              />
            </div>
            <div className="max-h-64 overflow-y-auto divide-y divide-border border border-border rounded">
              {searchResults.map((p) => (
                <button
                  key={p.bcProductId}
                  type="button"
                  onClick={() => {
                    setItems((prev) =>
                      prev.map((it) =>
                        it.id === assignTargetId
                          ? {
                              ...it,
                              matchStatus: "MANUAL",
                              assignedProduct: p,
                              skip: false,
                            }
                          : it
                      )
                    );
                    setAssignTargetId(null);
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-surface-muted cursor-pointer"
                >
                  <div className="font-medium truncate">{p.name}</div>
                  <div className="text-[11px] text-muted-foreground font-mono">
                    #{p.bcProductId} &middot; {p.sku || "No SKU"}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* Integrated Image Studio */}
      <ImageStudioModal
        open={Boolean(studioState)}
        target={studioState?.target ?? null}
        onClose={() => setStudioState(null)}
        onSave={(result: ImageStudioSaveResult) => {
          if (!studioState) return;
          setItems((prev) =>
            prev.map((it) => {
              if (it.id !== studioState.itemId) return it;
              URL.revokeObjectURL(it.previewUrl);
              return {
                ...it,
                file: result.file,
                outputFormat: result.outputFormat,
                previewUrl: URL.createObjectURL(result.file),
              };
            })
          );
        }}
      />
    </div>
  );
}
