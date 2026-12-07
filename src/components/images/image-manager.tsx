"use client";

import * as React from "react";
import {
  Search,
  RefreshCw,
  UploadCloud,
  Star,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Copy,
  ImageOff,
  Loader2,
  Check,
  X,
  Eye,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ImageRecord {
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

interface ProductSummary {
  bcProductId: number;
  name: string;
  sku: string;
  brandName: string | null;
  images: ImageRecord[];
}

interface QueuedFile {
  id: string;
  file: File;
  previewUrl: string;
  description: string;
}

export function VisualImageManager() {
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [imageFilter, setImageFilter] = React.useState("all");
  const [products, setProducts] = React.useState<ProductSummary[]>([]);
  const [loadingList, setLoadingList] = React.useState(true);
  const [selectedProductId, setSelectedProductId] = React.useState<number | null>(
    null
  );

  const [gallery, setGallery] = React.useState<ImageRecord[]>([]);
  const [orderDirty, setOrderDirty] = React.useState(false);
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  // Alt text edits keyed by bcImageId
  const [altEdits, setAltEdits] = React.useState<Record<number, string>>({});

  // Pre-upload queue
  const [queuedFiles, setQueuedFiles] = React.useState<QueuedFile[]>([]);
  const [dragActive, setDragActive] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Modals
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ImageRecord | null>(
    null
  );
  const [copyOpen, setCopyOpen] = React.useState(false);
  const [copySearch, setCopySearch] = React.useState("");
  const [copyTargetId, setCopyTargetId] = React.useState<number | null>(null);
  const [copyCandidates, setCopyCandidates] = React.useState<ProductSummary[]>(
    []
  );

  React.useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const loadProducts = React.useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "100",
        sortBy: "bcProductId",
        sortDir: "desc",
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (imageFilter !== "all") params.set("imageFilter", imageFilter);

      const res = await fetch(`/api/products?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load products");
      const items: ProductSummary[] = json.items ?? [];
      setProducts(items);
      if (items.length > 0) {
        setSelectedProductId((prev) =>
          prev && items.some((p) => p.bcProductId === prev)
            ? prev
            : items[0].bcProductId
        );
      } else {
        setSelectedProductId(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
    } finally {
      setLoadingList(false);
    }
  }, [debouncedSearch, imageFilter]);

  React.useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const selectedProduct = React.useMemo(
    () => products.find((p) => p.bcProductId === selectedProductId) ?? null,
    [products, selectedProductId]
  );

  const selectedIndex = React.useMemo(
    () => products.findIndex((p) => p.bcProductId === selectedProductId),
    [products, selectedProductId]
  );

  const syncGalleryState = React.useCallback(
    (imgs: ImageRecord[], productId: number) => {
      setGallery(imgs);
      setOrderDirty(false);
      const nextAlt: Record<number, string> = {};
      for (const img of imgs) nextAlt[img.bcImageId] = img.description ?? "";
      setAltEdits(nextAlt);
      setProducts((prev) =>
        prev.map((p) =>
          p.bcProductId === productId ? { ...p, images: imgs } : p
        )
      );
    },
    []
  );

  React.useEffect(() => {
    if (!selectedProduct) {
      setGallery([]);
      return;
    }
    syncGalleryState(selectedProduct.images ?? [], selectedProduct.bcProductId);
  }, [selectedProduct?.bcProductId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleRefreshFromBigCommerce = async () => {
    if (!selectedProductId) return;
    setBusyAction("refresh");
    setError(null);
    try {
      const res = await fetch(
        `/api/images?productId=${selectedProductId}&refresh=true`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Refresh failed");
      syncGalleryState(json.images ?? [], selectedProductId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setBusyAction(null);
    }
  };

  const enqueueFiles = (fileList: FileList | File[]) => {
    const valid = Array.from(fileList).filter((f) =>
      f.type.startsWith("image/")
    );
    const items: QueuedFile[] = valid.map((file) => ({
      id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      description: "",
    }));
    setQueuedFiles((prev) => [...prev, ...items]);
  };

  const handleUploadQueued = async () => {
    if (!selectedProductId || queuedFiles.length === 0) return;
    setBusyAction("upload");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("productId", String(selectedProductId));
      queuedFiles.forEach((q, idx) => {
        fd.append("files", q.file);
        fd.append(`description_${idx}`, q.description);
      });

      const res = await fetch("/api/images", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");

      queuedFiles.forEach((q) => URL.revokeObjectURL(q.previewUrl));
      setQueuedFiles([]);
      syncGalleryState(json.images ?? [], selectedProductId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusyAction(null);
    }
  };

  const runImageAction = async (
    actionName: string,
    payload: Record<string, unknown>
  ) => {
    if (!selectedProductId) return;
    setBusyAction(actionName);
    setError(null);
    try {
      const res = await fetch("/api/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Image update failed");
      if (json.images && payload.action !== "copy") {
        syncGalleryState(json.images, selectedProductId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image update failed");
    } finally {
      setBusyAction(null);
    }
  };

  const moveImage = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= gallery.length) return;
    const next = [...gallery];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    setGallery(next);
    setOrderDirty(true);
  };

  React.useEffect(() => {
    if (!copyOpen) return;
    const t = setTimeout(async () => {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "20",
      });
      if (copySearch.trim()) params.set("search", copySearch.trim());
      const res = await fetch(`/api/products?${params.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setCopyCandidates(
          (json.items ?? []).filter(
            (p: ProductSummary) => p.bcProductId !== selectedProductId
          )
        );
      }
    }, 200);
    return () => clearTimeout(t);
  }, [copyOpen, copySearch, selectedProductId]);

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left Panel: Searchable Product List */}
      <aside className="w-80 shrink-0 border-r border-border bg-surface flex flex-col">
        <div className="p-3 border-b border-border space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name, ID..."
              className="h-8 w-full rounded-md border border-border bg-background pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>
          <select
            value={imageFilter}
            onChange={(e) => setImageFilter(e.target.value)}
            className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="all">All Products</option>
            <option value="none">Without Images (0)</option>
            <option value="one">Only 1 Image</option>
            <option value="has">Has Images (1+)</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {loadingList ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              Loading products...
            </div>
          ) : products.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No matching products.
            </div>
          ) : (
            products.map((p) => {
              const thumb =
                p.images.find((i) => i.isThumbnail)?.urlTiny ||
                p.images[0]?.urlTiny;
              const isSelected = p.bcProductId === selectedProductId;
              return (
                <button
                  key={p.bcProductId}
                  type="button"
                  onClick={() => setSelectedProductId(p.bcProductId)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-primary/10 border-l-2 border-l-primary"
                      : "hover:bg-surface-muted/60"
                  }`}
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded border border-border object-cover bg-white"
                    />
                  ) : (
                    <div className="h-9 w-9 shrink-0 rounded border border-border bg-surface-muted flex items-center justify-center text-muted-foreground">
                      <ImageOff className="h-3.5 w-3.5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{p.name}</div>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground mt-0.5">
                      <span className="font-mono truncate">
                        {p.sku || `#${p.bcProductId}`}
                      </span>
                      <Badge
                        variant={p.images.length === 0 ? "warning" : "default"}
                      >
                        {p.images.length} img
                      </Badge>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Panel: Selected Product Gallery & Uploader */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto bg-background">
        {!selectedProduct ? (
          <div className="flex-1 flex items-center justify-center text-xs text-muted-foreground">
            Select a product from the list to manage its images.
          </div>
        ) : (
          <div className="p-5 space-y-5 max-w-5xl">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold truncate">
                    {selectedProduct.name}
                  </h2>
                  <Badge variant="default" className="font-mono">
                    #{selectedProduct.bcProductId}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                  SKU: {selectedProduct.sku || "—"} &middot;{" "}
                  {selectedProduct.brandName ?? "No Brand"}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={selectedIndex <= 0}
                  onClick={() =>
                    setSelectedProductId(
                      products[selectedIndex - 1].bcProductId
                    )
                  }
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    selectedIndex < 0 || selectedIndex >= products.length - 1
                  }
                  onClick={() =>
                    setSelectedProductId(
                      products[selectedIndex + 1].bcProductId
                    )
                  }
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={gallery.length === 0 || busyAction !== null}
                  onClick={() => {
                    setCopyTargetId(null);
                    setCopyOpen(true);
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy to Product
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() => void handleRefreshFromBigCommerce()}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${
                      busyAction === "refresh" ? "animate-spin" : ""
                    }`}
                  />
                  Refresh from BC
                </Button>
              </div>
            </div>

            {error && (
              <div className="rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-400">
                {error}
              </div>
            )}

            {/* Drag-and-Drop Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) {
                  enqueueFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-lg border-2 border-dashed p-5 text-center cursor-pointer transition-colors ${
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
                  if (e.target.files?.length) enqueueFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <UploadCloud className="h-6 w-6 mx-auto text-primary mb-1.5" />
              <p className="text-xs font-medium">
                Drag and drop images here, or click to select files
              </p>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Supports JPG, PNG, WebP, GIF. Preview before uploading to
                BigCommerce.
              </p>
            </div>

            {/* Pre-Upload Preview Queue */}
            {queuedFiles.length > 0 && (
              <div className="rounded-lg border border-border bg-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    Ready to Upload ({queuedFiles.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        queuedFiles.forEach((q) =>
                          URL.revokeObjectURL(q.previewUrl)
                        );
                        setQueuedFiles([]);
                      }}
                    >
                      Clear Queue
                    </Button>
                    <Button
                      size="sm"
                      disabled={busyAction !== null}
                      onClick={() => void handleUploadQueued()}
                    >
                      {busyAction === "upload" && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      Upload {queuedFiles.length} Image(s)
                    </Button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {queuedFiles.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-md border border-border p-2 space-y-1.5 bg-background"
                    >
                      <div className="relative aspect-square rounded overflow-hidden bg-white">
                        <img
                          src={q.previewUrl}
                          alt={q.file.name}
                          className="h-full w-full object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(q.previewUrl);
                            setQueuedFiles((prev) =>
                              prev.filter((item) => item.id !== q.id)
                            );
                          }}
                          className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white hover:bg-black cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                      <div className="text-[11px] font-mono truncate">
                        {q.file.name}
                      </div>
                      <input
                        value={q.description}
                        onChange={(e) =>
                          setQueuedFiles((prev) =>
                            prev.map((item) =>
                              item.id === q.id
                                ? { ...item, description: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="Alt text (optional)"
                        className="h-7 w-full rounded border border-border bg-surface px-2 text-[11px]"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Existing BigCommerce Gallery */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Product Gallery ({gallery.length})
                </h3>
                {orderDirty && (
                  <Button
                    size="sm"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void runImageAction("reorder", {
                        action: "reorder",
                        productId: selectedProductId,
                        orderedImageIds: gallery.map((g) => g.bcImageId),
                      })
                    }
                  >
                    {busyAction === "reorder" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    Save Image Order
                  </Button>
                )}
              </div>

              {gallery.length === 0 ? (
                <div className="rounded-lg border border-border bg-surface p-10 text-center text-xs text-muted-foreground">
                  This product has no images in BigCommerce yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {gallery.map((img, idx) => (
                    <div
                      key={img.bcImageId}
                      className={`rounded-lg border bg-surface overflow-hidden flex flex-col ${
                        img.isThumbnail
                          ? "border-primary ring-1 ring-primary/30"
                          : "border-border"
                      }`}
                    >
                      <div className="relative aspect-square bg-white border-b border-border group">
                        <img
                          src={img.urlStandard || img.urlThumbnail}
                          alt={img.description || selectedProduct.name}
                          className="h-full w-full object-contain p-2"
                        />
                        {img.isThumbnail && (
                          <Badge
                            variant="primary"
                            className="absolute top-2 left-2 bg-primary text-primary-foreground"
                          >
                            <Star className="h-3 w-3 fill-current" /> Primary
                          </Badge>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewUrl(img.urlZoom || img.urlStandard)
                          }
                          className="absolute top-2 right-2 rounded-md bg-black/60 p-1.5 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Preview full size"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="p-3 space-y-2.5 text-xs flex-1 flex flex-col justify-between">
                        <div className="flex gap-1.5">
                          <input
                            value={altEdits[img.bcImageId] ?? ""}
                            onChange={(e) =>
                              setAltEdits((prev) => ({
                                ...prev,
                                [img.bcImageId]: e.target.value,
                              }))
                            }
                            placeholder="Alt text / description..."
                            className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 px-2"
                            disabled={busyAction !== null}
                            onClick={() =>
                              void runImageAction("updateAlt", {
                                action: "updateAlt",
                                productId: selectedProductId,
                                imageId: img.bcImageId,
                                description: altEdits[img.bcImageId] ?? "",
                              })
                            }
                          >
                            Save
                          </Button>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-border">
                          <div className="flex items-center gap-1">
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === 0}
                              onClick={() => moveImage(idx, -1)}
                              title="Move left"
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={idx === gallery.length - 1}
                              onClick={() => moveImage(idx, 1)}
                              title="Move right"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </Button>
                          </div>

                          <div className="flex items-center gap-1">
                            {!img.isThumbnail && (
                              <Button
                                variant="secondary"
                                size="sm"
                                className="h-7 px-2"
                                disabled={busyAction !== null}
                                onClick={() =>
                                  void runImageAction("setPrimary", {
                                    action: "setPrimary",
                                    productId: selectedProductId,
                                    imageId: img.bcImageId,
                                  })
                                }
                              >
                                <Star className="h-3 w-3" />
                                Set Primary
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              disabled={busyAction !== null}
                              onClick={() => setDeleteTarget(img)}
                              title="Delete image"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox Preview */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
          onClick={() => setPreviewUrl(null)}
        >
          <img
            src={previewUrl}
            alt="Full size preview"
            className="max-h-[90vh] max-w-[90vw] rounded-lg bg-white object-contain"
          />
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-lg border border-border bg-surface p-4 space-y-3 text-xs shadow-xl">
            <h3 className="text-sm font-semibold">Delete Product Image?</h3>
            <p className="text-muted-foreground">
              This will permanently delete image #{deleteTarget.bcImageId} from
              BigCommerce. This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={busyAction !== null}
                onClick={async () => {
                  const targetId = deleteTarget.bcImageId;
                  setDeleteTarget(null);
                  await runImageAction("delete", {
                    action: "delete",
                    productId: selectedProductId,
                    imageId: targetId,
                  });
                }}
              >
                Delete Image
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Copy Images to Another Product Modal */}
      {copyOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-surface p-4 space-y-3 text-xs shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Copy {gallery.length} Image(s) to Another Product
              </h3>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setCopyOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <input
              value={copySearch}
              onChange={(e) => setCopySearch(e.target.value)}
              placeholder="Search target product by SKU or name..."
              className="h-8 w-full rounded border border-border bg-background px-2.5 text-xs"
            />
            <div className="max-h-56 overflow-y-auto divide-y divide-border border border-border rounded">
              {copyCandidates.map((c) => (
                <button
                  key={c.bcProductId}
                  type="button"
                  onClick={() => setCopyTargetId(c.bcProductId)}
                  className={`w-full px-3 py-2 text-left hover:bg-surface-muted cursor-pointer ${
                    copyTargetId === c.bcProductId ? "bg-primary/10" : ""
                  }`}
                >
                  <div className="font-medium truncate">{c.name}</div>
                  <div className="text-[11px] text-muted-foreground font-mono">
                    #{c.bcProductId} &middot; {c.sku || "No SKU"}
                  </div>
                </button>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCopyOpen(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={!copyTargetId || busyAction !== null}
                onClick={async () => {
                  if (!copyTargetId) return;
                  await runImageAction("copy", {
                    action: "copy",
                    targetProductId: copyTargetId,
                    images: gallery.map((g) => ({
                      url: g.urlZoom || g.urlStandard,
                      description: g.description,
                    })),
                  });
                  setCopyOpen(false);
                }}
              >
                Copy Images
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
