"use client";

import * as React from "react";
import {
  X,
  UploadCloud,
  Star,
  Trash2,
  Eye,
  Loader2,
  GripVertical,
  RotateCcw,
  CheckCircle2,
  XCircle,
  RefreshCw,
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

interface BcImageRecord {
  bcImageId: number;
  bcProductId: number;
  isThumbnail: boolean;
  sortOrder: number;
  description: string;
  urlZoom: string;
  urlStandard: string;
  urlThumbnail: string;
  urlTiny: string;
}

type GalleryItem =
  | {
      kind: "existing";
      key: string;
      bcImageId: number;
      previewUrl: string;
      zoomUrl: string;
      description: string;
    }
  | {
      kind: "new";
      key: string;
      file: File;
      originalFile?: File;
      originalFilename?: string;
      outputFormat?: string;
      conversionWarning?: string;
      previewUrl: string;
      uploadStatus?: "PENDING" | "UPLOADING" | "SUCCESS" | "FAILED";
      uploadError?: string | null;
      uploadedImageId?: number;
    };

interface ImageManagerModalProps {
  open: boolean;
  productId: number | null;
  productName: string;
  onClose: () => void;
  onSaved: () => void;
}

export function ImageManagerModal({
  open,
  productId,
  productName,
  onClose,
  onSaved,
}: ImageManagerModalProps) {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [initialExistingIds, setInitialExistingIds] = React.useState<number[]>(
    []
  );
  const [items, setItems] = React.useState<GalleryItem[]>([]);
  const [removedIds, setRemovedIds] = React.useState<number[]>([]);
  const [selectedKeys, setSelectedKeys] = React.useState<Set<string>>(
    new Set()
  );

  const [draggedIdx, setDraggedIdx] = React.useState<number | null>(null);
  const [fileDragActive, setFileDragActive] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [studioState, setStudioState] = React.useState<{
    itemKey: string;
    target: ImageStudioTarget;
  } | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = React.useState(false);
  const [pendingRemoveKeys, setPendingRemoveKeys] = React.useState<string[]>(
    []
  );

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const loadImages = React.useCallback(async (pid: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/images?productId=${pid}&refresh=true`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load images");
      const imgs: BcImageRecord[] = json.images ?? [];
      setInitialExistingIds(imgs.map((i) => i.bcImageId));
      setItems(
        imgs.map((i) => ({
          kind: "existing",
          key: `ex-${i.bcImageId}`,
          bcImageId: i.bcImageId,
          previewUrl: i.urlStandard || i.urlThumbnail || i.urlTiny,
          zoomUrl: i.urlZoom || i.urlStandard,
          description: i.description ?? "",
        }))
      );
      setRemovedIds([]);
      setSelectedKeys(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load images");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open && productId) {
      void loadImages(productId);
    } else if (!open) {
      // Cleanup object URLs on close
      setItems((prev) => {
        prev.forEach((it) => {
          if (it.kind === "new") URL.revokeObjectURL(it.previewUrl);
        });
        return [];
      });
    }
  }, [open, productId, loadImages]);

  const addFiles = async (fileList: FileList | File[]) => {
    const valid = Array.from(fileList).filter((f) => isSupportedImageFile(f));
    if (valid.length === 0) {
      setError("No supported image files found (JPEG, PNG, WebP, GIF, AVIF).");
      return;
    }
    setError(null);
    const settings = await loadImageProcessingSettings();
    const newItems: GalleryItem[] = [];
    const warnings: string[] = [];

    for (const rawFile of valid) {
      try {
        const converted = await convertImageFile(rawFile, settings);
        if (converted.warning) warnings.push(converted.warning);
        newItems.push({
          kind: "new",
          key: `new-${converted.file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file: converted.file,
          originalFile: settings.preserveOriginalFiles ? rawFile : undefined,
          originalFilename: converted.originalFilename,
          outputFormat: converted.outputFormat,
          conversionWarning: converted.warning,
          previewUrl: URL.createObjectURL(converted.file),
          uploadStatus: "PENDING",
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : `Failed to process "${rawFile.name}"`
        );
      }
    }

    if (warnings.length > 0) {
      setError(warnings.join(" "));
    }
    if (newItems.length > 0) {
      setItems((prev) => [...prev, ...newItems]);
    }
  };

  const handleReorderDrop = (targetIdx: number) => {
    if (draggedIdx === null || draggedIdx === targetIdx) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(draggedIdx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setDraggedIdx(null);
  };

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const requestRemove = (keys: string[]) => {
    const hasExisting = keys.some((k) =>
      items.find((i) => i.key === k && i.kind === "existing")
    );
    if (hasExisting) {
      setPendingRemoveKeys(keys);
      setConfirmRemoveOpen(true);
    } else {
      executeRemove(keys);
    }
  };

  const executeRemove = (keys: string[]) => {
    const keySet = new Set(keys);
    const newlyRemovedExisting: number[] = [];

    setItems((prev) =>
      prev.filter((it) => {
        if (!keySet.has(it.key)) return true;
        if (it.kind === "existing") {
          newlyRemovedExisting.push(it.bcImageId);
        } else {
          URL.revokeObjectURL(it.previewUrl);
        }
        return false;
      })
    );

    if (newlyRemovedExisting.length > 0) {
      setRemovedIds((prev) => [...prev, ...newlyRemovedExisting]);
    }
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => next.delete(k));
      return next;
    });
    setConfirmRemoveOpen(false);
    setPendingRemoveKeys([]);
  };

  const pendingSummary = React.useMemo(() => {
    const addedCount = items.filter(
      (i) => i.kind === "new" && !i.uploadedImageId
    ).length;
    const removedCount = removedIds.length;
    const currentExistingIds = items
      .filter((i): i is Extract<GalleryItem, { kind: "existing" }> => i.kind === "existing")
      .map((i) => i.bcImageId);
    const remainingInitial = initialExistingIds.filter(
      (id) => !removedIds.includes(id)
    );
    const orderChanged =
      addedCount > 0 ||
      currentExistingIds.some((id, idx) => remainingInitial[idx] !== id);

    return {
      addedCount,
      removedCount,
      orderChanged,
      hasChanges: addedCount > 0 || removedCount > 0 || orderChanged,
    };
  }, [items, removedIds, initialExistingIds]);

  const failedUploadsCount = React.useMemo(
    () =>
      items.filter((i) => i.kind === "new" && i.uploadStatus === "FAILED")
        .length,
    [items]
  );

  const handleSaveChanges = async (onlyRetryFailed = false) => {
    if (!productId) return;
    setSaving(true);
    setError(null);

    let workingItems = [...items];
    let anyUploadFailed = false;

    try {
      // 1. Upload newly added images one by one (or retry failed ones)
      for (let idx = 0; idx < workingItems.length; idx++) {
        const it = workingItems[idx];
        if (it.kind !== "new") continue;
        if (it.uploadedImageId) continue; // already uploaded in an earlier partial run
        if (onlyRetryFailed && it.uploadStatus !== "FAILED") continue;

        setItems((prev) =>
          prev.map((p) =>
            p.key === it.key
              ? { ...p, uploadStatus: "UPLOADING", uploadError: null }
              : p
          )
        );

        try {
          const fd = new FormData();
          fd.append("productId", String(productId));
          fd.append("files", it.file);
          fd.append("isThumbnail_0", String(idx === 0));
          if (it.originalFilename) {
            fd.append("originalFilename_0", it.originalFilename);
          }
          if (it.outputFormat) {
            fd.append("outputFormat_0", it.outputFormat);
          }

          const res = await fetch("/api/images", { method: "POST", body: fd });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error || "Upload failed");

          const serverImages: BcImageRecord[] = json.images ?? [];
          const latestImg = serverImages[serverImages.length - 1];
          const newBcId = latestImg?.bcImageId;

          workingItems[idx] = {
            ...it,
            uploadStatus: "SUCCESS",
            uploadedImageId: newBcId,
          };
          setItems([...workingItems]);
        } catch (err) {
          anyUploadFailed = true;
          const msg = err instanceof Error ? err.message : "Upload failed";
          workingItems[idx] = {
            ...it,
            uploadStatus: "FAILED",
            uploadError: msg,
          };
          setItems([...workingItems]);
        }
      }

      // 2. Delete removed existing images
      if (!onlyRetryFailed && removedIds.length > 0) {
        const remainingRemoved: number[] = [];
        for (const imgId of removedIds) {
          const res = await fetch("/api/images", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "delete",
              productId,
              imageId: imgId,
            }),
          });
          if (!res.ok) {
            remainingRemoved.push(imgId);
          }
        }
        setRemovedIds(remainingRemoved);
      }

      // 3. Persist final order & primary image (first item in gallery)
      const orderedIds = workingItems
        .map((it) =>
          it.kind === "existing" ? it.bcImageId : it.uploadedImageId
        )
        .filter((id): id is number => typeof id === "number" && id > 0);

      if (orderedIds.length > 0) {
        const reorderRes = await fetch("/api/images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "reorder",
            productId,
            orderedImageIds: orderedIds,
          }),
        });
        if (!reorderRes.ok) {
          const j = await reorderRes.json();
          throw new Error(j.error || "Failed to save image order");
        }

        // Ensure first image is marked primary in BigCommerce
        const primaryRes = await fetch("/api/images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "setPrimary",
            productId,
            imageId: orderedIds[0],
          }),
        });
        if (!primaryRes.ok) {
          const j = await primaryRes.json();
          throw new Error(j.error || "Failed to set primary image");
        }
      }

      // 4. Refresh authoritative state & notify Product Editor
      onSaved();
      if (!anyUploadFailed) {
        await loadImages(productId);
        onClose();
      } else {
        setError(
          "Some images failed to upload. Succeeded changes were saved — you can retry the failed uploads below."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save image changes"
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open || !productId) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg border border-border bg-surface shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3 gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold truncate">
              Manage Images — {productName}
            </h2>
            <p className="text-[11px] text-muted-foreground font-mono">
              Product #{productId} &middot; Drag images to reorder (first image
              is Primary)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || saving}
              onClick={() => void loadImages(productId)}
              title="Refresh from BigCommerce"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              disabled={saving}
              onClick={onClose}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div
          className="flex-1 overflow-y-auto p-4 space-y-4 text-xs"
          onDragOver={(e) => {
            if (
              e.dataTransfer.types.includes("Files") ||
              e.dataTransfer.types.includes("text/uri-list") ||
              e.dataTransfer.types.includes("text/html")
            ) {
              e.preventDefault();
              setFileDragActive(true);
            }
          }}
          onDragLeave={() => setFileDragActive(false)}
          onDrop={(e) => {
            if (
              e.dataTransfer.files?.length ||
              e.dataTransfer.types.includes("text/uri-list") ||
              e.dataTransfer.types.includes("text/html")
            ) {
              e.preventDefault();
              setFileDragActive(false);
              void extractDroppedImages(e.dataTransfer).then(({ files, errors }) => {
                if (errors.length > 0) setError(errors.join(" "));
                if (files.length > 0) void addFiles(files);
              });
            }
          }}
          onPaste={(e) => {
            void extractPastedImages(e.clipboardData).then(({ files, errors }) => {
              if (errors.length > 0) setError(errors.join(" "));
              if (files.length > 0) void addFiles(files);
            });
          }}
        >
          {/* Upload Dropzone */}
          <div
            onClick={() => !saving && fileInputRef.current?.click()}
            className={`flex items-center justify-between gap-4 rounded-lg border-2 border-dashed px-4 py-3 cursor-pointer transition-colors ${
              fileDragActive
                ? "border-primary bg-primary/5"
                : "border-border hover:border-border-strong bg-surface-muted/40"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <div className="flex items-center gap-3">
              <UploadCloud className="h-5 w-5 text-primary shrink-0" />
              <div>
                <p className="font-medium">
                  Drop new images here or click to upload
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Upload multiple images, preview, and reorder before saving.
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm">
              Add Images
            </Button>
          </div>

          {/* Selection & Pending Changes Bar */}
          {(selectedKeys.size > 0 || pendingSummary.hasChanges) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/60 px-3 py-2">
              <div className="flex items-center gap-2">
                {selectedKeys.size > 0 && (
                  <>
                    <Badge variant="primary">
                      {selectedKeys.size} selected
                    </Badge>
                    <Button
                      variant="destructive"
                      size="sm"
                      className="h-7"
                      disabled={saving}
                      onClick={() => requestRemove(Array.from(selectedKeys))}
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove Selected
                    </Button>
                  </>
                )}
              </div>

              {pendingSummary.hasChanges && (
                <div className="flex items-center gap-2 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  <span>Pending:</span>
                  {pendingSummary.addedCount > 0 && (
                    <Badge variant="success">
                      +{pendingSummary.addedCount} new
                    </Badge>
                  )}
                  {pendingSummary.removedCount > 0 && (
                    <Badge variant="destructive">
                      -{pendingSummary.removedCount} removed
                    </Badge>
                  )}
                  {pendingSummary.orderChanged && (
                    <Badge variant="warning">Reordered</Badge>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-red-700 dark:text-red-400">
              {error}
            </div>
          )}

          {/* Gallery Grid */}
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-14 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading product images from BigCommerce...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-border py-12 text-center text-muted-foreground">
              No images on this product. Drop files above to add images.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {items.map((item, idx) => {
                const isSelected = selectedKeys.has(item.key);
                const isPrimary = idx === 0;
                return (
                  <div
                    key={item.key}
                    draggable={!saving}
                    onDragStart={() => setDraggedIdx(idx)}
                    onDragOver={(e) => {
                      if (draggedIdx !== null) e.preventDefault();
                    }}
                    onDrop={() => handleReorderDrop(idx)}
                    className={`group relative rounded-lg border bg-background overflow-hidden flex flex-col transition-all ${
                      isPrimary
                        ? "border-primary ring-1 ring-primary/30"
                        : isSelected
                          ? "border-primary/70"
                          : "border-border"
                    }`}
                  >
                    {/* Top Controls Overlay */}
                    <div className="flex items-center justify-between px-2 py-1.5 border-b border-border bg-surface-muted/40">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={saving}
                          onChange={() => toggleSelect(item.key)}
                          className="cursor-pointer"
                        />
                        <GripVertical className="h-3.5 w-3.5 text-muted-foreground cursor-grab" />
                      </div>
                      <div className="flex items-center gap-1">
                        {isPrimary && (
                          <Badge variant="primary">
                            <Star className="h-2.5 w-2.5 fill-current" /> Primary
                          </Badge>
                        )}
                        {item.kind === "new" && (
                          <Badge variant="warning">New</Badge>
                        )}
                      </div>
                    </div>

                    {/* Image Thumbnail */}
                    <div className="relative aspect-square bg-white">
                      <img
                        src={item.previewUrl}
                        alt=""
                        className="h-full w-full object-contain p-2"
                      />
                      <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => {
                            if (item.kind === "existing") {
                              setStudioState({
                                itemKey: item.key,
                                target: {
                                  mode: "existing",
                                  filename: `product-${productId}-img-${item.bcImageId}.webp`,
                                  imageUrl: item.zoomUrl || item.previewUrl,
                                  bcImageId: item.bcImageId,
                                },
                              });
                            } else {
                              setStudioState({
                                itemKey: item.key,
                                target: {
                                  mode: "new",
                                  filename: item.originalFilename || item.file.name,
                                  file: item.originalFile || item.file,
                                },
                              });
                            }
                          }}
                          className="rounded bg-primary/90 p-1 text-white hover:bg-primary cursor-pointer"
                          title="Edit in Image Studio"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewUrl(
                              item.kind === "existing"
                                ? item.zoomUrl
                                : item.previewUrl
                            )
                          }
                          className="rounded bg-black/60 p-1 text-white cursor-pointer"
                          title="Preview larger"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Upload Progress / Status Overlay */}
                      {item.kind === "new" && item.uploadStatus === "UPLOADING" && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                          <Loader2 className="h-5 w-5 animate-spin" />
                        </div>
                      )}
                      {item.kind === "new" && item.uploadStatus === "SUCCESS" && (
                        <div className="absolute bottom-1.5 right-1.5 rounded-full bg-emerald-600 p-0.5 text-white">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </div>
                      )}
                      {item.kind === "new" && item.uploadStatus === "FAILED" && (
                        <div
                          className="absolute bottom-1.5 right-1.5 rounded-full bg-red-600 p-0.5 text-white"
                          title={item.uploadError ?? "Upload failed"}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                        </div>
                      )}
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between px-2 py-1.5 border-t border-border text-[11px]">
                      <span className="truncate text-muted-foreground font-mono">
                        {item.kind === "new"
                          ? item.file.name
                          : `#${item.bcImageId}`}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => requestRemove([item.key])}
                        className="text-muted-foreground hover:text-destructive cursor-pointer"
                        title="Remove image"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
          <span className="text-[11px] text-muted-foreground">
            {items.length} image(s) in gallery
          </span>
          <div className="flex items-center gap-2">
            {failedUploadsCount > 0 && !saving && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSaveChanges(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Failed ({failedUploadsCount})
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={saving || loading || !pendingSummary.hasChanges}
              onClick={() => void handleSaveChanges(false)}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Changes
            </Button>
          </div>
        </div>
      </div>

      {/* Lightbox Preview */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setPreviewUrl(null)}
        >
          <img
            src={previewUrl}
            alt="Full preview"
            className="max-h-[90vh] max-w-[90vw] rounded-lg bg-white object-contain"
          />
        </div>
      )}

      {/* Delete Confirmation */}
      {confirmRemoveOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-4 space-y-3 text-xs shadow-xl">
            <h3 className="text-sm font-semibold">Remove Selected Images?</h3>
            <p className="text-muted-foreground">
              {pendingRemoveKeys.length} image(s) will be removed from this
              product when you click <strong>Save Changes</strong>.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setConfirmRemoveOpen(false);
                  setPendingRemoveKeys([]);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => executeRemove(pendingRemoveKeys)}
              >
                Remove
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Integrated Image Studio */}
      <ImageStudioModal
        open={Boolean(studioState)}
        target={studioState?.target ?? null}
        onClose={() => setStudioState(null)}
        onSave={async (result: ImageStudioSaveResult) => {
          if (!studioState || !productId) return;
          if (studioState.target.mode === "new") {
            setItems((prev) =>
              prev.map((it) => {
                if (it.key !== studioState.itemKey || it.kind !== "new") return it;
                URL.revokeObjectURL(it.previewUrl);
                return {
                  ...it,
                  file: result.file,
                  outputFormat: result.outputFormat,
                  previewUrl: URL.createObjectURL(result.file),
                };
              })
            );
            return;
          }

          // Existing BigCommerce image: upload edited version first
          const fd = new FormData();
          fd.append("productId", String(productId));
          fd.append("files", result.file);
          fd.append("outputFormat_0", result.outputFormat);
          const existingIdx = items.findIndex((i) => i.key === studioState.itemKey);
          if (result.saveMode === "replace" && existingIdx === 0) {
            fd.append("isThumbnail_0", "true");
          }

          const uploadRes = await fetch("/api/images", {
            method: "POST",
            body: fd,
          });
          const uploadJson = await uploadRes.json();
          if (!uploadRes.ok) {
            throw new Error(uploadJson.error || "Failed to upload edited image");
          }

          if (result.saveMode === "replace" && result.bcImageId) {
            await fetch("/api/images", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "delete",
                productId,
                imageId: result.bcImageId,
              }),
            });
          }

          await loadImages(productId);
          onSaved();
        }}
      />
    </div>
  );
}
