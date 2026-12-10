"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { AgGridReact } from "ag-grid-react";
import {
  AllCommunityModule,
  ModuleRegistry,
  themeQuartz,
  colorSchemeDark,
  type ColDef,
  type CellValueChangedEvent,
  type GridReadyEvent,
  type GridApi,
  type ICellRendererParams,
} from "ag-grid-community";
import ExcelJS from "exceljs";
import {
  Search,
  Save,
  Undo2,
  Download,
  Columns3,
  Bookmark,
  Layers,
  ArrowDownToLine,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Trash2,
  ImageOff,
  AlertTriangle,
  Loader2,
  Pin,
  PinOff,
  FolderTree,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CategoryPickerModal } from "./category-picker-modal";
import { CategorySuggestModal } from "./category-suggest-modal";
import type { ProductInput } from "@/lib/category-suggestions/types";
import { formatNumber } from "@/lib/utils";
import type {
  GridRow,
  PendingEditMap,
  ProductApiRecord,
  SavedViewRecord,
} from "./types";
import { ReviewSaveModal } from "./review-save-modal";
import { ExtrasDrawer } from "./extras-drawer";
import { DescriptionEditorModal } from "./description-editor-modal";
import { ImageManagerModal } from "./image-manager-modal";

ModuleRegistry.registerModules([AllCommunityModule]);

const lightTheme = themeQuartz.withParams({
  fontSize: 12,
  rowHeight: 32,
  headerHeight: 34,
  cellHorizontalPadding: 8,
});

const darkTheme = themeQuartz.withPart(colorSchemeDark).withParams({
  fontSize: 12,
  rowHeight: 32,
  headerHeight: 34,
  cellHorizontalPadding: 8,
  backgroundColor: "#111827",
  headerBackgroundColor: "#1e293b",
  borderColor: "#1e293b",
});

function flattenProductsToRows(
  products: ProductApiRecord[],
  includeVariants: boolean
): GridRow[] {
  const rows: GridRow[] = [];
  for (const p of products) {
    const thumb =
      p.images.find((i) => i.isThumbnail)?.urlTiny ||
      p.images[0]?.urlTiny ||
      p.images[0]?.urlThumbnail ||
      null;

    rows.push({
      rowKey: `p-${p.bcProductId}`,
      entityType: "product",
      bcProductId: p.bcProductId,
      bcVariantId: null,
      optionSummary: "",
      thumbnailUrl: thumb,
      name: p.name,
      sku: p.sku,
      type: p.type,
      price: p.price,
      costPrice: p.costPrice,
      retailPrice: p.retailPrice,
      salePrice: p.salePrice,
      inventoryLevel: p.inventoryLevel,
      inventoryWarningLevel: p.inventoryWarningLevel,
      inventoryTracking: p.inventoryTracking,
      brandId: p.brandId,
      brandName: p.brandName ?? "",
      categoryIds: p.categoryIds ?? [],
      isVisible: p.isVisible,
      isFeatured: p.isFeatured,
      purchasingDisabled: false,
      availability: p.availability,
      condition: p.condition,
      weight: p.weight,
      width: p.width,
      height: p.height,
      depth: p.depth,
      upc: p.upc,
      gtin: p.gtin,
      mpn: p.mpn,
      sortOrder: p.sortOrder,
      description: p.description,
      pageTitle: p.pageTitle,
      metaDescription: p.metaDescription,
      searchKeywords: p.searchKeywords,
      customUrl: p.customUrl,
      variantsCount: p.variants.length,
      imagesCount: p.images.length,
      bcDateModified: p.bcDateModified,
    });

    if (includeVariants && p.variants.length > 0) {
      for (const v of p.variants) {
        const optSummary = Array.isArray(v.optionValuesJson)
          ? v.optionValuesJson
              .map((o) => `${o.option_display_name}: ${o.label}`)
              .join(", ")
          : `Variant #${v.bcVariantId}`;

        rows.push({
          rowKey: `v-${v.bcVariantId}`,
          entityType: "variant",
          bcProductId: p.bcProductId,
          bcVariantId: v.bcVariantId,
          optionSummary: optSummary,
          thumbnailUrl: v.imageUrl || thumb,
          name: p.name,
          sku: v.sku,
          type: p.type,
          price: v.price ?? p.price,
          costPrice: v.costPrice ?? p.costPrice,
          retailPrice: v.retailPrice ?? p.retailPrice,
          salePrice: v.salePrice ?? p.salePrice,
          inventoryLevel: v.inventoryLevel,
          inventoryWarningLevel: v.inventoryWarningLevel,
          inventoryTracking: p.inventoryTracking,
          brandId: p.brandId,
          brandName: p.brandName ?? "",
          categoryIds: p.categoryIds ?? [],
          isVisible: p.isVisible,
          isFeatured: p.isFeatured,
          purchasingDisabled: v.purchasingDisabled,
          availability: p.availability,
          condition: p.condition,
          weight: v.weight ?? p.weight,
          width: p.width,
          height: p.height,
          depth: p.depth,
          upc: v.upc,
          gtin: v.gtin,
          mpn: v.mpn,
          sortOrder: p.sortOrder,
          description: "",
          pageTitle: "",
          metaDescription: "",
          searchKeywords: "",
          customUrl: "",
          variantsCount: 0,
          imagesCount: 0,
          bcDateModified: p.bcDateModified,
        });
      }
    }
  }
  return rows;
}

export function SpreadsheetEditor() {
  const { resolvedTheme } = useTheme();
  const gridApiRef = React.useRef<GridApi<GridRow> | null>(null);

  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [brandId, setBrandId] = React.useState("all");
  const [visibility, setVisibility] = React.useState("all");
  const [imageFilter, setImageFilter] = React.useState("all");
  const [includeVariants, setIncludeVariants] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(100);

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [products, setProducts] = React.useState<ProductApiRecord[]>([]);
  const [brands, setBrands] = React.useState<
    Array<{ bcBrandId: number; name: string }>
  >([]);
  const [categories, setCategories] = React.useState<
    Array<{ bcCategoryId: number; parentId: number; name: string }>
  >([]);
  const [pagination, setPagination] = React.useState({
    page: 1,
    pageSize: 100,
    total: 0,
    totalPages: 1,
  });

  // Pending edits keyed by rowKey -> fieldKey -> { oldValue, newValue }
  const [pendingEdits, setPendingEdits] = React.useState<PendingEditMap>({});
  const [selectedCount, setSelectedCount] = React.useState(0);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [extrasTarget, setExtrasTarget] = React.useState<{
    id: number;
    name: string;
  } | null>(null);
  const [descriptionTarget, setDescriptionTarget] = React.useState<{
    rowKey: string;
    productId: number;
    productName: string;
    initialHtml: string;
    originalHtml: string;
  } | null>(null);
  const [imageTarget, setImageTarget] = React.useState<{
    id: number;
    name: string;
  } | null>(null);
  const [categoryTarget, setCategoryTarget] = React.useState<{
    productIds: number[];
    productLabel: string;
    initialCategoryIds: number[];
  } | null>(null);
  const [suggestProductsTarget, setSuggestProductsTarget] = React.useState<
    ProductInput[] | null
  >(null);

  // Column customization & Saved Views
  const [showColumnsMenu, setShowColumnsMenu] = React.useState(false);
  const [showViewsMenu, setShowViewsMenu] = React.useState(false);
  const [savedViews, setSavedViews] = React.useState<SavedViewRecord[]>([]);
  const [newViewName, setNewViewName] = React.useState("");
  const [prefs, setPrefs] = React.useState<{
    defaultPageSize: number;
    syncBatchSize: number;
    skipConflictsByDefault: boolean;
    columnVisibility: Record<string, boolean>;
  } | null>(null);
  const [prefsLoaded, setPrefsLoaded] = React.useState(false);
  const userModifiedColsRef = React.useRef(false);

  const DEFAULT_HIDDEN_COLS: Record<string, boolean> = {
    retailPrice: true,
    salePrice: true,
    width: true,
    height: true,
    depth: true,
    gtin: true,
    mpn: true,
    searchKeywords: true,
    customUrl: true,
    inventoryWarningLevel: true,
    sortOrder: true,
  };

  const DEFAULT_PINNED_COLS: Record<string, boolean> = {
    thumbnailUrl: true,
    bcProductId: true,
    sku: true,
    name: true,
  };

  const [hiddenCols, setHiddenCols] = React.useState<Record<string, boolean>>(
    { ...DEFAULT_HIDDEN_COLS }
  );
  const [pinnedCols, setPinnedCols] = React.useState<Record<string, boolean>>(
    { ...DEFAULT_PINNED_COLS }
  );

  // Bulk apply controls
  const [bulkField, setBulkField] = React.useState<string>("price");
  const [bulkValue, setBulkValue] = React.useState<string>("");

  // Excel-style rectangular cell range selection
  const [cellRange, setCellRange] = React.useState<{
    anchorRow: number;
    anchorColId: string;
    focusRow: number;
    focusColId: string;
  } | null>(null);
  const cellRangeRef = React.useRef(cellRange);
  const isDraggingRangeRef = React.useRef(false);
  const [copyToast, setCopyToast] = React.useState<string | null>(null);

  // Bulk Product Deletion state
  const [deleteModalOpen, setDeleteModalOpen] = React.useState(false);
  const [deleteScope, setDeleteScope] = React.useState<"selected" | "filtered">("selected");
  const [deleteLoadingPreview, setDeleteLoadingPreview] = React.useState(false);
  const [deletePreview, setDeletePreview] = React.useState<{
    totalCount: number;
    productIds: number[];
    sample: Array<{ bcProductId: number; name: string; sku: string; brandName: string | null }>;
  } | null>(null);
  const [deleteConfirmed, setDeleteConfirmed] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [deleteProgress, setDeleteProgress] = React.useState<{
    processed: number;
    total: number;
    succeededIds: number[];
    failed: Array<{ bcProductId: number; name: string; sku: string; error: string }>;
  } | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const stopDrag = () => {
      isDraggingRangeRef.current = false;
    };
    window.addEventListener("mouseup", stopDrag);
    return () => window.removeEventListener("mouseup", stopDrag);
  }, []);

  React.useEffect(() => {
    cellRangeRef.current = cellRange;
    gridApiRef.current?.refreshCells({ suppressFlash: true });
  }, [cellRange]);

  React.useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchProducts = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sortBy: "bcProductId",
        sortDir: "desc",
      });
      if (debouncedSearch) params.set("search", debouncedSearch);
      if (brandId !== "all") params.set("brandId", brandId);
      if (visibility !== "all") params.set("visibility", visibility);
      if (imageFilter !== "all") params.set("imageFilter", imageFilter);

      const res = await fetch(`/api/products?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load products");

      setProducts(json.items ?? []);
      setPagination(json.pagination);
      setBrands(json.meta?.brands ?? []);
      setCategories(json.meta?.categories ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, debouncedSearch, brandId, visibility, imageFilter]);

  const loadViews = React.useCallback(async () => {
    try {
      const res = await fetch("/api/views", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setSavedViews(json.views ?? []);
      }
    } catch {
      // ignore non-critical view load error
    }
  }, []);

  const loadPrefs = React.useCallback(async () => {
    try {
      const res = await fetch("/api/preferences", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        if (json.preferences) {
          setPrefs(json.preferences);
          const persisted = json.preferences.columnVisibility ?? {};
          // Merge defaults with persisted visibility: persisted overrides defaults,
          // but any column not in persisted keeps its default.
          const merged: Record<string, boolean> = { ...DEFAULT_HIDDEN_COLS };
          for (const [field, hidden] of Object.entries(persisted)) {
            merged[field] = Boolean(hidden);
          }
          const persistedPinned = json.preferences.pinnedColumns ?? {};
          const mergedPinned: Record<string, boolean> = { ...DEFAULT_PINNED_COLS };
          for (const [field, isPinned] of Object.entries(persistedPinned)) {
            mergedPinned[field] = Boolean(isPinned);
          }
          userModifiedColsRef.current = false;
          setHiddenCols(merged);
          setPinnedCols(mergedPinned);
        }
      }
    } catch {
      // ignore non-critical prefs load error
    } finally {
      setPrefsLoaded(true);
    }
  }, []);

  React.useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  React.useEffect(() => {
    void loadViews();
  }, [loadViews]);

  React.useEffect(() => {
    void loadPrefs();
  }, [loadPrefs]);

  React.useEffect(() => {
    if (!prefsLoaded || !userModifiedColsRef.current) return;
    const handle = setTimeout(() => {
      const payload = {
        columnVisibility: hiddenCols,
        pinnedColumns: pinnedCols,
      };
      void fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((res) => {
        if (res.ok) res.json().then((j) => setPrefs(j.preferences)).catch(() => {});
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(handle);
  }, [hiddenCols, pinnedCols, prefsLoaded]);

  const rows = React.useMemo(() => {
    const baseRows = flattenProductsToRows(products, includeVariants);
    // Overlay any pending edits onto the rows so edits survive pagination/reload
    return baseRows.map((r) => {
      const edits = pendingEdits[r.rowKey];
      if (!edits) return r;
      const merged: Record<string, unknown> = { ...r };
      for (const [k, diff] of Object.entries(edits)) {
        merged[k] = diff.newValue;
      }
      return merged as unknown as GridRow;
    });
  }, [products, includeVariants, pendingEdits]);

  const rowsByKey = React.useMemo(() => {
    const map = new Map<string, GridRow>();
    for (const r of rows) map.set(r.rowKey, r);
    return map;
  }, [rows]);

  const pendingStats = React.useMemo(() => {
    let rowCount = 0;
    let cellCount = 0;
    for (const fields of Object.values(pendingEdits)) {
      const keys = Object.keys(fields);
      if (keys.length > 0) {
        rowCount++;
        cellCount += keys.length;
      }
    }
    return { rowCount, cellCount };
  }, [pendingEdits]);

  // Warn before closing/reloading if there are unsaved changes
  React.useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (pendingStats.cellCount > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [pendingStats.cellCount]);

  const recordPendingChange = React.useCallback(
    (rowKey: string, field: string, oldValue: unknown, newValue: unknown) => {
      if (oldValue === newValue) return;
      setPendingEdits((prev) => {
        const existingRow = prev[rowKey] ?? {};
        const originalOld =
          existingRow[field] !== undefined
            ? existingRow[field].oldValue
            : oldValue;

        if (originalOld === newValue) {
          const nextRow = { ...existingRow };
          delete nextRow[field];
          if (Object.keys(nextRow).length === 0) {
            const next = { ...prev };
            delete next[rowKey];
            return next;
          }
          return { ...prev, [rowKey]: nextRow };
        }

        return {
          ...prev,
          [rowKey]: {
            ...existingRow,
            [field]: { oldValue: originalOld, newValue },
          },
        };
      });
    },
    []
  );

  const onCellValueChanged = React.useCallback(
    (event: CellValueChangedEvent<GridRow>) => {
      const field = event.colDef.field;
      if (!field || !event.data) return;
      recordPendingChange(
        event.data.rowKey,
        field,
        event.oldValue,
        event.newValue
      );
    },
    [recordPendingChange]
  );

  const isCellDirty = React.useCallback(
    (rowKey: string | undefined, field: string | undefined) => {
      if (!rowKey || !field) return false;
      return Boolean(pendingEdits[rowKey]?.[field]);
    },
    [pendingEdits]
  );

  const categoryNameMap = React.useMemo(() => {
    const map = new Map<number, string>();
    for (const c of categories) {
      map.set(c.bcCategoryId, c.name);
    }
    return map;
  }, [categories]);

  const brandNames = React.useMemo(
    () => brands.map((b) => b.name),
    [brands]
  );

  const columnDefs = React.useMemo<ColDef<GridRow>[]>(() => {
    const dirtyRule = {
      "bg-amber-500/15 dark:bg-amber-400/20 font-medium": (params: {
        data?: GridRow;
        colDef: ColDef<GridRow>;
      }) => isCellDirty(params.data?.rowKey, params.colDef.field),
    };

    const productOnlyEditable = (params: { data?: GridRow }) =>
      params.data?.entityType === "product";

    const defs = [
      {
        headerName: "",
        field: "thumbnailUrl",
        width: 48,
        pinned: "left",
        sortable: false,
        filter: false,
        editable: false,
        resizable: false,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          const canManage = row?.entityType === "product";
          const content = params.value ? (
            <img
              src={params.value}
              alt=""
              className="h-6 w-6 rounded object-cover border border-border bg-white"
            />
          ) : (
            <div className="h-6 w-6 rounded border border-border bg-surface-muted flex items-center justify-center text-muted-foreground">
              <ImageOff className="h-3 w-3" />
            </div>
          );

          if (!canManage || !row) return <div className="mt-0.5">{content}</div>;

          return (
            <button
              type="button"
              onClick={() =>
                setImageTarget({ id: row.bcProductId, name: row.name })
              }
              title="Click to manage product images"
              className="mt-0.5 rounded hover:ring-2 hover:ring-primary/50 transition-all cursor-pointer block"
            >
              {content}
            </button>
          );
        },
      },
      {
        headerName: "BC ID",
        field: "bcProductId",
        width: 82,
        pinned: "left",
        editable: false,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          if (!row) return null;
          if (row.entityType === "variant") {
            return (
              <span className="text-[10px] font-mono text-primary">
                ↳ V#{row.bcVariantId}
              </span>
            );
          }
          return <span className="font-mono text-muted-foreground">{row.bcProductId}</span>;
        },
      },
      {
        headerName: "SKU",
        field: "sku",
        width: 145,
        pinned: "left",
        editable: true,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Product Name / Variant",
        field: "name",
        width: 260,
        pinned: "left",
        editable: productOnlyEditable,
        cellClassRules: dirtyRule,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          if (!row) return null;
          if (row.entityType === "variant") {
            return (
              <span className="text-muted-foreground italic text-[11px]">
                {row.optionSummary}
              </span>
            );
          }
          return <span className="font-medium">{row.name}</span>;
        },
      },
      {
        headerName: "Brand",
        field: "brandName",
        width: 150,
        editable: productOnlyEditable,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["", ...brandNames] },
        onCellValueChanged: (e: any) => {
          if (!e.data) return;
          const matched = brands.find((b) => b.name === e.newValue);
          recordPendingChange(
            e.data.rowKey,
            "brandId",
            e.data.brandId,
            matched?.bcBrandId ?? 0
          );
        },
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Categories",
        field: "categoryIds",
        width: 200,
        editable: false,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          if (!row || row.entityType === "variant") return null;
          const ids = Array.isArray(row.categoryIds) ? row.categoryIds : [];
          const label =
            ids.length === 0
              ? "Assign categories..."
              : ids.map((id) => categoryNameMap.get(id) ?? `#${id}`).join(", ");
          return (
            <div className="flex items-center gap-1 w-full">
              <button
                type="button"
                onClick={() =>
                  setCategoryTarget({
                    productIds: [row.bcProductId],
                    productLabel: row.name,
                    initialCategoryIds: ids,
                  })
                }
                title={label}
                className={`text-left flex-1 min-w-0 truncate hover:underline cursor-pointer ${
                  ids.length === 0 ? "text-muted-foreground italic" : "text-primary"
                }`}
              >
                {label}
              </button>
              <button
                type="button"
                onClick={() =>
                  setSuggestProductsTarget([
                    {
                      bcProductId: row.bcProductId,
                      name: row.name,
                      brandName: row.brandName,
                      description: row.description,
                      sku: row.sku,
                      categoryIds: ids,
                    },
                  ])
                }
                title="Suggest Categories"
                className="shrink-0 rounded p-0.5 text-primary/70 hover:text-primary hover:bg-primary/10 cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
              </button>
            </div>
          );
        },
      },
      {
        headerName: "Price",
        field: "price",
        width: 95,
        editable: true,
        cellDataType: "number",
        valueParser: (p: any) =>
          p.newValue === "" || p.newValue == null ? null : Number(p.newValue),
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Cost Price",
        field: "costPrice",
        width: 95,
        editable: true,
        cellDataType: "number",
        valueParser: (p: any) =>
          p.newValue === "" || p.newValue == null ? null : Number(p.newValue),
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Retail Price",
        field: "retailPrice",
        width: 95,
        hide: hiddenCols.retailPrice,
        editable: true,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Sale Price",
        field: "salePrice",
        width: 95,
        hide: hiddenCols.salePrice,
        editable: true,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Inventory",
        field: "inventoryLevel",
        width: 95,
        editable: true,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Low Stock Warn",
        field: "inventoryWarningLevel",
        width: 115,
        hide: hiddenCols.inventoryWarningLevel,
        editable: true,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Tracking",
        field: "inventoryTracking",
        width: 110,
        editable: productOnlyEditable,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["none", "product", "variant"] },
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Visible",
        field: "isVisible",
        width: 85,
        editable: productOnlyEditable,
        cellDataType: "boolean",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Featured",
        field: "isFeatured",
        width: 85,
        editable: productOnlyEditable,
        cellDataType: "boolean",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Availability",
        field: "availability",
        width: 115,
        editable: productOnlyEditable,
        cellEditor: "agSelectCellEditor",
        cellEditorParams: { values: ["available", "disabled", "preorder"] },
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Weight",
        field: "weight",
        width: 85,
        editable: true,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Width",
        field: "width",
        width: 80,
        hide: hiddenCols.width,
        editable: productOnlyEditable,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Height",
        field: "height",
        width: 80,
        hide: hiddenCols.height,
        editable: productOnlyEditable,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Depth",
        field: "depth",
        width: 80,
        hide: hiddenCols.depth,
        editable: productOnlyEditable,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "UPC",
        field: "upc",
        width: 130,
        editable: true,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "GTIN",
        field: "gtin",
        width: 130,
        hide: hiddenCols.gtin,
        editable: true,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "MPN",
        field: "mpn",
        width: 120,
        hide: hiddenCols.mpn,
        editable: true,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "SEO Page Title",
        field: "pageTitle",
        width: 220,
        editable: productOnlyEditable,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Meta Description",
        field: "metaDescription",
        width: 260,
        editable: productOnlyEditable,
        cellEditor: "agLargeTextCellEditor",
        cellEditorPopup: true,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Description",
        field: "description",
        width: 240,
        editable: false,
        cellClassRules: dirtyRule,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          if (!row || row.entityType === "variant") return null;
          const plainText = String(params.value ?? "")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
          const baseProduct = products.find(
            (p) => p.bcProductId === row.bcProductId
          );
          return (
            <button
              type="button"
              onClick={() =>
                setDescriptionTarget({
                  rowKey: row.rowKey,
                  productId: row.bcProductId,
                  productName: row.name,
                  initialHtml: String(params.value ?? ""),
                  originalHtml: baseProduct?.description ?? String(params.value ?? ""),
                })
              }
              title="Click to open Rich Text / HTML description editor"
              className="flex w-full items-center justify-between gap-2 text-left cursor-pointer hover:text-primary"
            >
              <span className="truncate text-xs">
                {plainText || (
                  <span className="italic text-muted-foreground">Empty</span>
                )}
              </span>
              <span className="shrink-0 text-[10px] font-medium text-primary">
                Edit
              </span>
            </button>
          );
        },
      },
      {
        headerName: "Search Keywords",
        field: "searchKeywords",
        width: 180,
        hide: hiddenCols.searchKeywords,
        editable: productOnlyEditable,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Custom URL",
        field: "customUrl",
        width: 190,
        hide: hiddenCols.customUrl,
        editable: productOnlyEditable,
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Sort Order",
        field: "sortOrder",
        width: 95,
        hide: hiddenCols.sortOrder,
        editable: productOnlyEditable,
        cellDataType: "number",
        cellClassRules: dirtyRule,
      },
      {
        headerName: "Fields / Meta",
        field: "variantsCount",
        width: 105,
        editable: false,
        sortable: false,
        filter: false,
        cellRenderer: (params: ICellRendererParams<GridRow>) => {
          const row = params.data;
          if (!row || row.entityType === "variant") return null;
          return (
            <button
              type="button"
              onClick={() =>
                setExtrasTarget({ id: row.bcProductId, name: row.name })
              }
              className="text-[11px] text-primary hover:underline cursor-pointer"
            >
              Inspect ({row.variantsCount}v)
            </button>
          );
        },
      },
    ];
    return defs.map((c: any) =>
      c && c.field
        ? {
            ...c,
            hide: Boolean(hiddenCols[c.field]),
            pinned: pinnedCols[c.field] ? "left" : null,
          }
        : c
    ) as ColDef<GridRow>[];
  }, [brandNames, brands, categoryNameMap, hiddenCols, pinnedCols, isCellDirty, products, recordPendingChange]);

  // Sync React hiddenCols & pinnedCols state imperatively to AG Grid
  React.useEffect(() => {
    const api = gridApiRef.current;
    if (!api) return;
    const visibleFields: string[] = [];
    const hiddenFields: string[] = [];
    const pinnedFields: string[] = [];
    const unpinnedFields: string[] = [];
    for (const col of columnDefs) {
      if (!col.field) continue;
      if (hiddenCols[col.field]) hiddenFields.push(col.field);
      else visibleFields.push(col.field);
      if (pinnedCols[col.field]) pinnedFields.push(col.field);
      else unpinnedFields.push(col.field);
    }
    if (visibleFields.length > 0) api.setColumnsVisible(visibleFields, true);
    if (hiddenFields.length > 0) api.setColumnsVisible(hiddenFields, false);
    if (pinnedFields.length > 0) api.setColumnsPinned(pinnedFields, "left");
    if (unpinnedFields.length > 0) api.setColumnsPinned(unpinnedFields, null);
  }, [hiddenCols, pinnedCols, columnDefs]);

  const handleFillDown = React.useCallback(() => {
    const api = gridApiRef.current;
    if (!api) return;
    const focused = api.getFocusedCell();
    const selectedNodes = api.getSelectedNodes();
    if (!focused || selectedNodes.length < 2) return;

    const field = focused.column.getColDef().field;
    if (!field || focused.column.getColDef().editable === false) return;

    const sortedNodes = [...selectedNodes].sort(
      (a, b) => (a.rowIndex ?? 0) - (b.rowIndex ?? 0)
    );
    const sourceVal = sortedNodes[0]?.data
      ? (sortedNodes[0].data as unknown as Record<string, unknown>)[field]
      : undefined;

    for (let i = 1; i < sortedNodes.length; i++) {
      const target = sortedNodes[i].data;
      if (!target) continue;
      if (target.entityType === "variant" && field === "name") continue;
      const oldVal = (target as unknown as Record<string, unknown>)[field];
      recordPendingChange(target.rowKey, field, oldVal, sourceVal);
    }
  }, [recordPendingChange]);

  const isCellInRange = React.useCallback(
    (rowIndex: number | null | undefined, colId: string | undefined) => {
      const range = cellRangeRef.current;
      const api = gridApiRef.current;
      if (!range || !api || rowIndex == null || !colId) return false;
      const cols = api.getAllDisplayedColumns();
      const c1 = cols.findIndex((c) => c.getColId() === range.anchorColId);
      const c2 = cols.findIndex((c) => c.getColId() === range.focusColId);
      const cIdx = cols.findIndex((c) => c.getColId() === colId);
      if (c1 < 0 || c2 < 0 || cIdx < 0) return false;
      const minR = Math.min(range.anchorRow, range.focusRow);
      const maxR = Math.max(range.anchorRow, range.focusRow);
      const minC = Math.min(c1, c2);
      const maxC = Math.max(c1, c2);
      return rowIndex >= minR && rowIndex <= maxR && cIdx >= minC && cIdx <= maxC;
    },
    []
  );

  const handleCopyRange = React.useCallback(
    async (e: React.KeyboardEvent<HTMLDivElement>) => {
      const api = gridApiRef.current;
      if (!api) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;
      if (api.getEditingCells().length > 0) return;
      const nativeSel = window.getSelection()?.toString();
      if (nativeSel) return;

      const range = cellRangeRef.current;
      const focused = api.getFocusedCell();
      const cols = api.getAllDisplayedColumns().filter((c) => Boolean(c.getColDef().field));

      let minR = 0;
      let maxR = 0;
      let minC = 0;
      let maxC = 0;

      if (range) {
        const c1 = cols.findIndex((c) => c.getColId() === range.anchorColId);
        const c2 = cols.findIndex((c) => c.getColId() === range.focusColId);
        if (c1 < 0 || c2 < 0) return;
        minR = Math.min(range.anchorRow, range.focusRow);
        maxR = Math.max(range.anchorRow, range.focusRow);
        minC = Math.min(c1, c2);
        maxC = Math.max(c1, c2);
      } else if (focused) {
        const cIdx = cols.findIndex((c) => c.getColId() === focused.column.getColId());
        if (cIdx < 0) return;
        minR = maxR = focused.rowIndex;
        minC = maxC = cIdx;
      } else {
        return;
      }

      e.preventDefault();
      const lines: string[] = [];
      for (let r = minR; r <= maxR; r++) {
        const node = api.getDisplayedRowAtIndex(r);
        const rowData = node?.data as unknown as Record<string, unknown> | undefined;
        const cells: string[] = [];
        for (let c = minC; c <= maxC; c++) {
          const col = cols[c];
          const field = col.getColDef().field;
          if (!rowData || !field) {
            cells.push("");
            continue;
          }
          const raw = rowData[field];
          if (raw === null || raw === undefined) {
            cells.push("");
          } else if (field === "categoryIds" && Array.isArray(raw)) {
            cells.push(raw.join(", "));
          } else if (typeof raw === "boolean") {
            cells.push(raw ? "TRUE" : "FALSE");
          } else {
            cells.push(String(raw).replace(/\t/g, " ").replace(/\r?\n/g, " "));
          }
        }
        lines.push(cells.join("\t"));
      }

      const tsv = lines.join("\n");
      try {
        await navigator.clipboard.writeText(tsv);
        const rowCount = maxR - minR + 1;
        const colCount = maxC - minC + 1;
        setCopyToast(`Copied ${rowCount}×${colCount} cell${rowCount * colCount > 1 ? "s" : ""}`);
        setTimeout(() => setCopyToast(null), 2000);
      } catch {
        // ignore clipboard permission error
      }
    },
    []
  );

  const openDeleteModal = async (scope: "selected" | "filtered") => {
    setDeleteScope(scope);
    setDeleteModalOpen(true);
    setDeleteLoadingPreview(true);
    setDeletePreview(null);
    setDeleteConfirmed(false);
    setDeleteProgress(null);
    setDeleteError(null);

    try {
      const selectedRows = gridApiRef.current?.getSelectedRows() ?? [];
      const selectedProductIds = Array.from(
        new Set(
          selectedRows
            .filter((r) => r.entityType === "product")
            .map((r) => r.bcProductId)
        )
      );

      if (scope === "selected" && selectedProductIds.length === 0) {
        throw new Error("Select at least one product row to delete.");
      }

      const res = await fetch("/api/products/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          scope === "selected"
            ? { mode: "preview", productIds: selectedProductIds }
            : {
                mode: "preview",
                filters: {
                  search: debouncedSearch,
                  brandId,
                  visibility,
                  imageFilter,
                },
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to preview deletion");
      setDeletePreview(json);
    } catch (err) {
      setDeleteError(
        err instanceof Error ? err.message : "Failed to preview deletion"
      );
    } finally {
      setDeleteLoadingPreview(false);
    }
  };

  const executeBulkDelete = async (targetIds: number[]) => {
    if (targetIds.length === 0) return;
    setDeleting(true);
    setDeleteError(null);
    const total = targetIds.length;
    let processed = 0;
    const succeededIds: number[] = [];
    const failed: Array<{
      bcProductId: number;
      name: string;
      sku: string;
      error: string;
    }> = [];

    setDeleteProgress({ processed: 0, total, succeededIds: [], failed: [] });

    try {
      for (let i = 0; i < targetIds.length; i += 10) {
        const chunk = targetIds.slice(i, i + 10);
        const res = await fetch("/api/products/delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "execute", productIds: chunk }),
        });
        const json = await res.json();
        if (!res.ok) {
          for (const id of chunk) {
            failed.push({
              bcProductId: id,
              name: `Product #${id}`,
              sku: "",
              error: json.error || "Batch delete failed",
            });
          }
        } else {
          succeededIds.push(...(json.succeededIds ?? []));
          failed.push(...(json.failed ?? []));
        }
        processed += chunk.length;
        setDeleteProgress({
          processed,
          total,
          succeededIds: [...succeededIds],
          failed: [...failed],
        });
      }

      if (succeededIds.length > 0) {
        gridApiRef.current?.deselectAll();
        await fetchProducts();
      }
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Deletion failed");
    } finally {
      setDeleting(false);
    }
  };

  // Excel Clipboard Paste handler (TSV from Excel/Sheets)
  const handleGridPaste = React.useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      const api = gridApiRef.current;
      if (!api) return;
      const focused = api.getFocusedCell();
      if (!focused) return;

      // Only intercept multi-cell TSV paste when not actively editing a single input
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;

      const text = e.clipboardData.getData("text/plain");
      if (!text || (!text.includes("\t") && !text.includes("\n"))) return;

      e.preventDefault();
      const matrix = text
        .replace(/\r\n/g, "\n")
        .replace(/\n$/, "")
        .split("\n")
        .map((line) => line.split("\t"));

      const displayedCols = api.getAllDisplayedColumns();
      const startColIdx = displayedCols.findIndex(
        (c) => c.getColId() === focused.column.getColId()
      );
      if (startColIdx < 0) return;

      const startRowIdx = focused.rowIndex;

      for (let r = 0; r < matrix.length; r++) {
        const node = api.getDisplayedRowAtIndex(startRowIdx + r);
        const rowData = node?.data;
        if (!rowData) break;

        for (let c = 0; c < matrix[r].length; c++) {
          const col = displayedCols[startColIdx + c];
          if (!col) break;
          const colDef = col.getColDef();
          const field = colDef.field;
          if (!field || colDef.editable === false) continue;

          const rawStr = matrix[r][c];
          let parsedVal: unknown = rawStr;
          if (colDef.cellDataType === "number") {
            const n = Number(rawStr.replace(/[$,]/g, ""));
            if (Number.isNaN(n)) continue;
            parsedVal = n;
          } else if (colDef.cellDataType === "boolean") {
            parsedVal = ["true", "1", "yes"].includes(rawStr.toLowerCase());
          }

          const oldVal = (rowData as unknown as Record<string, unknown>)[field];
          recordPendingChange(rowData.rowKey, field, oldVal, parsedVal);
        }
      }
    },
    [recordPendingChange]
  );

  const handleBulkApply = () => {
    const api = gridApiRef.current;
    if (!api) return;
    const selected = api.getSelectedRows();
    if (selected.length === 0) return;

    for (const row of selected) {
      const oldVal = (row as unknown as Record<string, unknown>)[bulkField];
      let newVal: unknown = bulkValue;
      if (
        ["price", "costPrice", "retailPrice", "salePrice", "inventoryLevel"].includes(
          bulkField
        )
      ) {
        if (bulkValue.endsWith("%")) {
          const pct = Number.parseFloat(bulkValue.slice(0, -1));
          if (Number.isNaN(pct)) continue;
          const base = Number(oldVal ?? 0);
          newVal = Number((base * (1 + pct / 100)).toFixed(2));
        } else {
          const num = Number(bulkValue);
          if (Number.isNaN(num)) continue;
          newVal = num;
        }
      } else if (bulkField === "isVisible" || bulkField === "isFeatured") {
        newVal = bulkValue === "true";
      }
      recordPendingChange(row.rowKey, bulkField, oldVal, newVal);
    }
  };

  const handleExportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Genesis Products");
    const visibleCols = columnDefs.filter(
      (c) => c.field && c.field !== "thumbnailUrl" && c.field !== "variantsCount" && !c.hide
    );

    ws.columns = visibleCols.map((c) => ({
      header: c.headerName ?? c.field ?? "",
      key: c.field ?? "",
      width: Math.max(14, Math.round((c.width ?? 120) / 7)),
    }));

    for (const r of rows) {
      const rowObj: Record<string, unknown> = {};
      for (const c of visibleCols) {
        if (c.field) {
          rowObj[c.field] = (r as unknown as Record<string, unknown>)[c.field];
        }
      }
      ws.addRow(rowObj);
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `genesis-products-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveView = async () => {
    if (!newViewName.trim() || !gridApiRef.current) return;
    const colState = gridApiRef.current.getColumnState();
    const res = await fetch("/api/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newViewName.trim(),
        columnsJson: colState,
      }),
    });
    if (res.ok) {
      setNewViewName("");
      await loadViews();
    }
  };

  const handleApplyView = (view: SavedViewRecord) => {
    if (!gridApiRef.current || !Array.isArray(view.columnsJson)) return;
    gridApiRef.current.applyColumnState({
      state: view.columnsJson,
      applyOrder: true,
    });
    const nextHidden: Record<string, boolean> = {};
    for (const col of view.columnsJson as Array<{ colId?: string; hide?: boolean }>) {
      if (col.colId) {
        nextHidden[col.colId] = Boolean(col.hide);
      }
    }
    userModifiedColsRef.current = true;
    setHiddenCols(nextHidden);
    setShowViewsMenu(false);
  };

  const handleDeleteView = async (id: string) => {
    const res = await fetch(`/api/views?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) await loadViews();
  };

  return (
    <div
      className="flex flex-col h-full"
      onPaste={handleGridPaste}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "d") {
          e.preventDefault();
          handleFillDown();
          return;
        }
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
          void handleCopyRange(e);
          return;
        }
        if (
          e.shiftKey &&
          ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
        ) {
          const api = gridApiRef.current;
          const activeTag = document.activeElement?.tagName.toLowerCase();
          if (
            !api ||
            activeTag === "input" ||
            activeTag === "textarea" ||
            api.getEditingCells().length > 0
          ) {
            return;
          }
          const range = cellRangeRef.current;
          if (!range) return;
          e.preventDefault();
          const cols = api.getAllDisplayedColumns().filter((c) => Boolean(c.getColDef().field));
          const colIdx = cols.findIndex((c) => c.getColId() === range.focusColId);
          if (colIdx < 0) return;
          const maxRow = Math.max(0, api.getDisplayedRowCount() - 1);
          let nextRow = range.focusRow;
          let nextColIdx = colIdx;
          if (e.key === "ArrowUp") nextRow = Math.max(0, nextRow - 1);
          if (e.key === "ArrowDown") nextRow = Math.min(maxRow, nextRow + 1);
          if (e.key === "ArrowLeft") nextColIdx = Math.max(0, nextColIdx - 1);
          if (e.key === "ArrowRight") nextColIdx = Math.min(cols.length - 1, nextColIdx + 1);
          setCellRange({
            ...range,
            focusRow: nextRow,
            focusColId: cols[nextColIdx].getColId(),
          });
        }
      }}
    >
      {/* Primary Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name, brand, ID..."
              className="h-8 w-56 rounded-md border border-border bg-background pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <select
            value={brandId}
            onChange={(e) => {
              setBrandId(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="all">All Brands</option>
            {brands.map((b) => (
              <option key={b.bcBrandId} value={String(b.bcBrandId)}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="all">All Visibility</option>
            <option value="visible">Visible</option>
            <option value="hidden">Hidden</option>
          </select>

          <select
            value={imageFilter}
            onChange={(e) => {
              setImageFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-background px-2 text-xs"
          >
            <option value="all">All Images</option>
            <option value="none">Missing Images</option>
            <option value="has">Has Images</option>
          </select>

          <Button
            variant={includeVariants ? "default" : "outline"}
            size="sm"
            onClick={() => setIncludeVariants((v) => !v)}
            title="Show or hide product variants below each product"
          >
            <Layers className="h-3.5 w-3.5" />
            Variants {includeVariants ? "On" : "Off"}
          </Button>

          {(debouncedSearch ||
            brandId !== "all" ||
            visibility !== "all" ||
            imageFilter !== "all") && (
            <Button
              variant="outline"
              size="sm"
              className="text-red-600 border-red-500/40 hover:bg-red-500/10"
              onClick={() => void openDeleteModal("filtered")}
              title="Delete all products matching the current filters"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Matching ({formatNumber(pagination.total)})
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 relative">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setShowColumnsMenu((v) => !v);
              setShowViewsMenu(false);
            }}
          >
            <Columns3 className="h-3.5 w-3.5" />
            Columns
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setShowViewsMenu((v) => !v);
              setShowColumnsMenu(false);
            }}
          >
            <Bookmark className="h-3.5 w-3.5" />
            Views ({savedViews.length})
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleExportExcel()}
            disabled={rows.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchProducts()}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
          </Button>

          {pendingStats.cellCount > 0 && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPendingEdits({})}
              >
                <Undo2 className="h-3.5 w-3.5" />
                Discard ({pendingStats.cellCount})
              </Button>
              <Button size="sm" onClick={() => setReviewOpen(true)}>
                <Save className="h-3.5 w-3.5" />
                Review &amp; Save ({pendingStats.rowCount})
              </Button>
            </>
          )}

          {/* Columns Visibility & Freeze Popover */}
          {showColumnsMenu && (
            <div className="absolute right-24 top-10 z-40 w-72 max-h-80 overflow-y-auto rounded-md border border-border bg-surface p-3 shadow-lg text-xs space-y-1.5">
              <div className="flex items-center justify-between pb-1.5 border-b border-border">
                <span className="font-semibold">Columns &amp; Freeze</span>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      userModifiedColsRef.current = true;
                      const allVisible: Record<string, boolean> = {};
                      for (const c of columnDefs) {
                        if (c.field) allVisible[c.field] = false;
                      }
                      setHiddenCols(allVisible);
                    }}
                    className="text-primary hover:underline cursor-pointer"
                  >
                    Show all
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      userModifiedColsRef.current = true;
                      setHiddenCols({ ...DEFAULT_HIDDEN_COLS });
                      setPinnedCols({ ...DEFAULT_PINNED_COLS });
                    }}
                    className="text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
              {columnDefs
                .filter((c) => c.field && c.headerName)
                .map((c) => {
                  const field = c.field!;
                  const isHidden = Boolean(hiddenCols[field]);
                  const isPinned = Boolean(pinnedCols[field]);
                  return (
                    <div
                      key={field}
                      className="flex items-center justify-between gap-2 py-0.5"
                    >
                      <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={!isHidden}
                          onChange={() => {
                            userModifiedColsRef.current = true;
                            setHiddenCols((prev) => ({
                              ...prev,
                              [field]: !isHidden,
                            }));
                          }}
                        />
                        <span className="truncate">{c.headerName}</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          userModifiedColsRef.current = true;
                          setPinnedCols((prev) => ({
                            ...prev,
                            [field]: !isPinned,
                          }));
                        }}
                        title={isPinned ? "Unfreeze column" : "Freeze column to left"}
                        className={`rounded p-1 cursor-pointer transition-colors ${
                          isPinned
                            ? "text-primary bg-primary/10 hover:bg-primary/20"
                            : "text-muted-foreground hover:text-foreground hover:bg-surface-muted"
                        }`}
                      >
                        {isPinned ? (
                          <Pin className="h-3 w-3" />
                        ) : (
                          <PinOff className="h-3 w-3 opacity-50" />
                        )}
                      </button>
                    </div>
                  );
                })}
            </div>
          )}

          {/* Saved Views Popover */}
          {showViewsMenu && (
            <div className="absolute right-0 top-10 z-40 w-72 rounded-md border border-border bg-surface p-3 shadow-lg text-xs space-y-2.5">
              <div className="font-semibold border-b border-border pb-1">
                Saved Column Layouts
              </div>
              <div className="flex gap-1.5">
                <input
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                  placeholder="New layout name..."
                  className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs"
                />
                <Button
                  size="sm"
                  className="h-7"
                  disabled={!newViewName.trim()}
                  onClick={() => void handleSaveView()}
                >
                  Save
                </Button>
              </div>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {savedViews.length === 0 ? (
                  <p className="text-muted-foreground py-2">
                    No saved views yet.
                  </p>
                ) : (
                  savedViews.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between rounded px-2 py-1 hover:bg-surface-muted"
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyView(v)}
                        className="text-left font-medium flex-1 truncate cursor-pointer"
                      >
                        {v.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteView(v.id)}
                        className="text-muted-foreground hover:text-destructive ml-2 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bulk Selection & Unsaved Changes Bar */}
      {(selectedCount > 0 || pendingStats.cellCount > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted/70 px-3 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {selectedCount > 0 && (
              <>
                <Badge variant="primary">{selectedCount} selected</Badge>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7"
                  onClick={handleFillDown}
                  title="Fill top selected row's focused cell down (Ctrl/Cmd+D)"
                >
                  <ArrowDownToLine className="h-3 w-3" />
                  Fill Down
                </Button>
                <div className="flex items-center gap-1 border-l border-border pl-2">
                  <SlidersHorizontal className="h-3 w-3 text-muted-foreground" />
                  <select
                    value={bulkField}
                    onChange={(e) => setBulkField(e.target.value)}
                    className="h-7 rounded border border-border bg-background px-1.5 text-xs"
                  >
                    <option value="price">Price (fixed or +10%)</option>
                    <option value="costPrice">Cost Price</option>
                    <option value="salePrice">Sale Price</option>
                    <option value="inventoryLevel">Inventory Level</option>
                    <option value="isVisible">Visible (true/false)</option>
                  </select>
                  <input
                    value={bulkValue}
                    onChange={(e) => setBulkValue(e.target.value)}
                    placeholder="Value or 10%..."
                    className="h-7 w-28 rounded border border-border bg-background px-2 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-7"
                    onClick={handleBulkApply}
                  >
                    Apply
                  </Button>
                </div>
                <div className="flex items-center gap-1.5 border-l border-border pl-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7"
                    onClick={() => gridApiRef.current?.deselectAll()}
                  >
                    Clear Selection
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => {
                      const selectedRows = gridApiRef.current?.getSelectedRows() ?? [];
                      const ids = Array.from(
                        new Set(
                          selectedRows
                            .filter((r) => r.entityType === "product")
                            .map((r) => r.bcProductId)
                        )
                      );
                      if (ids.length === 0) return;
                      const firstRow = selectedRows.find((r) => r.entityType === "product");
                      setCategoryTarget({
                        productIds: ids,
                        productLabel: firstRow?.name ?? `${ids.length} products`,
                        initialCategoryIds:
                          ids.length === 1 && firstRow ? firstRow.categoryIds : [],
                      });
                    }}
                  >
                    <FolderTree className="h-3 w-3" />
                    Categories
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => {
                      const selectedRows = gridApiRef.current?.getSelectedRows() ?? [];
                      const byProductId = new Map<number, ProductInput>();
                      for (const r of selectedRows) {
                        if (r.entityType !== "product") continue;
                        if (!byProductId.has(r.bcProductId)) {
                          byProductId.set(r.bcProductId, {
                            bcProductId: r.bcProductId,
                            name: r.name,
                            brandName: r.brandName,
                            description: r.description,
                            sku: r.sku,
                            categoryIds: r.categoryIds,
                          });
                        }
                      }
                      const list = Array.from(byProductId.values());
                      if (list.length === 0) return;
                      setSuggestProductsTarget(list);
                    }}
                  >
                    <Sparkles className="h-3 w-3" />
                    Suggest Categories
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-7"
                    onClick={() => void openDeleteModal("selected")}
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete Selected
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-red-600 border-red-500/40 hover:bg-red-500/10"
                    onClick={() => void openDeleteModal("filtered")}
                  >
                    Delete Matching Filters
                  </Button>
                </div>
              </>
            )}
          </div>

          {pendingStats.cellCount > 0 && (
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              {pendingStats.cellCount} unsaved cell(s) across{" "}
              {pendingStats.rowCount} row(s) — Tip: paste directly from Excel
            </div>
          )}
        </div>
      )}

      {/* AG Grid Container */}
      <div className="flex-1 min-h-0">
        {error ? (
          <div className="p-6 text-center text-xs text-red-600">{error}</div>
        ) : (
          <AgGridReact<GridRow>
            theme={resolvedTheme === "dark" ? darkTheme : lightTheme}
            rowData={rows}
            columnDefs={columnDefs}
            getRowId={(params) => params.data.rowKey}
            defaultColDef={{
              sortable: true,
              filter: true,
              resizable: true,
              cellClassRules: {
                "bg-sky-500/15 ring-1 ring-inset ring-sky-500/50": (params) =>
                  isCellInRange(params.node?.rowIndex, params.column?.getColId()),
              },
            }}
            onCellMouseDown={(e) => {
              const mouseEvt = e.event as MouseEvent | undefined;
              if (!mouseEvt || mouseEvt.button !== 0) return;
              if (!e.colDef.field || e.rowIndex == null) return;
              const targetEl = mouseEvt.target as HTMLElement | null;
              if (targetEl?.closest("button, input, select, a")) return;

              const colId = e.column.getColId();
              if (mouseEvt.shiftKey && cellRangeRef.current) {
                setCellRange({
                  ...cellRangeRef.current,
                  focusRow: e.rowIndex,
                  focusColId: colId,
                });
              } else {
                setCellRange({
                  anchorRow: e.rowIndex,
                  anchorColId: colId,
                  focusRow: e.rowIndex,
                  focusColId: colId,
                });
                isDraggingRangeRef.current = true;
              }
            }}
            onCellMouseOver={(e) => {
              if (!isDraggingRangeRef.current || e.rowIndex == null || !e.colDef.field) {
                return;
              }
              const colId = e.column.getColId();
              setCellRange((prev) =>
                prev
                  ? { ...prev, focusRow: e.rowIndex!, focusColId: colId }
                  : null
              );
            }}
            rowSelection={{
              mode: "multiRow",
              checkboxes: true,
              headerCheckbox: true,
            }}
            selectionColumnDef={{
              pinned: "left",
              lockPosition: "left",
              width: 44,
              maxWidth: 44,
              resizable: false,
              suppressHeaderMenuButton: true,
              headerTooltip: "Select products for bulk actions / deletion",
              cellClass: "bg-surface-muted/40 border-r border-border",
            }}
            stopEditingWhenCellsLoseFocus
            onGridReady={(e: GridReadyEvent<GridRow>) => {
              gridApiRef.current = e.api;
              const visibleFields: string[] = [];
              const hiddenFields: string[] = [];
              const pinnedFields: string[] = [];
              const unpinnedFields: string[] = [];
              for (const col of columnDefs) {
                if (!col.field) continue;
                if (hiddenCols[col.field]) hiddenFields.push(col.field);
                else visibleFields.push(col.field);
                if (pinnedCols[col.field]) pinnedFields.push(col.field);
                else unpinnedFields.push(col.field);
              }
              if (visibleFields.length > 0) e.api.setColumnsVisible(visibleFields, true);
              if (hiddenFields.length > 0) e.api.setColumnsVisible(hiddenFields, false);
              if (pinnedFields.length > 0) e.api.setColumnsPinned(pinnedFields, "left");
              if (unpinnedFields.length > 0) e.api.setColumnsPinned(unpinnedFields, null);
            }}
            onSelectionChanged={() => {
              setSelectedCount(
                gridApiRef.current?.getSelectedRows().length ?? 0
              );
            }}
            onCellValueChanged={onCellValueChanged}
          />
        )}
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between border-t border-border bg-surface px-3 py-1.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>
            Page {pagination.page} of {pagination.totalPages} (
            {formatNumber(pagination.total)} products)
          </span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="h-6 rounded border border-border bg-background px-1.5 text-[11px]"
          >
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
            <option value={250}>250 / page</option>
          </select>
          {copyToast && (
            <Badge variant="primary" className="ml-2">
              {copyToast}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-7"
            disabled={page >= pagination.totalPages || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Review & Save Modal */}
      <ReviewSaveModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        pendingEdits={pendingEdits}
        rowsByKey={rowsByKey}
        onSuccessRows={(succeededKeys) => {
          setPendingEdits((prev) => {
            const next = { ...prev };
            for (const key of succeededKeys) {
              delete next[key];
            }
            return next;
          });
          void fetchProducts();
        }}
      />

      {/* Custom Fields & Metafields Drawer */}
      <ExtrasDrawer
        productId={extrasTarget?.id ?? null}
        productName={extrasTarget?.name ?? ""}
        onClose={() => setExtrasTarget(null)}
      />

      {/* Rich Text & HTML Description Editor Modal */}
      <DescriptionEditorModal
        open={Boolean(descriptionTarget)}
        productId={descriptionTarget?.productId ?? 0}
        productName={descriptionTarget?.productName ?? ""}
        initialHtml={descriptionTarget?.initialHtml ?? ""}
        onClose={() => setDescriptionTarget(null)}
        onApply={(newHtml) => {
          if (descriptionTarget) {
            recordPendingChange(
              descriptionTarget.rowKey,
              "description",
              descriptionTarget.originalHtml,
              newHtml
            );
          }
          setDescriptionTarget(null);
        }}
      />

      {/* Shopify-Style Image Management Popup */}
      <ImageManagerModal
        open={Boolean(imageTarget)}
        productId={imageTarget?.id ?? null}
        productName={imageTarget?.name ?? ""}
        onClose={() => setImageTarget(null)}
        onSaved={() => {
          void fetchProducts();
        }}
      />

      {/* BigCommerce Category Picker Modal */}
      {categoryTarget && (
        <CategoryPickerModal
          key={categoryTarget.productIds.join(",")}
          open={true}
          productIds={categoryTarget.productIds}
          productLabel={categoryTarget.productLabel}
          initialCategoryIds={categoryTarget.initialCategoryIds}
          onClose={() => setCategoryTarget(null)}
          onSaved={() => {
            void fetchProducts();
          }}
        />
      )}

      {/* Rule-Based Category Suggestion Modal */}
      {suggestProductsTarget && (
        <CategorySuggestModal
          key={suggestProductsTarget.map((p) => p.bcProductId).join(",")}
          open={true}
          products={suggestProductsTarget}
          onClose={() => setSuggestProductsTarget(null)}
          onSaved={() => {
            void fetchProducts();
          }}
        />
      )}

      {/* Bulk Delete Confirmation & Results Modal */}
      {deleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-lg border border-border bg-surface p-5 shadow-xl space-y-4 text-xs">
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-semibold">
                {deleteScope === "selected"
                  ? "Delete Selected BigCommerce Products"
                  : "Delete Products Matching Current Filters"}
              </h3>
            </div>

            {deleteLoadingPreview ? (
              <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Calculating affected products...</span>
              </div>
            ) : deleteError ? (
              <div className="rounded border border-red-500/30 bg-red-500/10 p-3 text-red-700 dark:text-red-400">
                {deleteError}
              </div>
            ) : deleteProgress ? (
              <div className="space-y-3">
                <div className="flex justify-between font-medium">
                  <span>
                    {deleting
                      ? `Deleting products (${deleteProgress.processed}/${deleteProgress.total})...`
                      : "Deletion Complete"}
                  </span>
                  <span>
                    <strong className="text-emerald-600">
                      {deleteProgress.succeededIds.length} deleted
                    </strong>
                    {deleteProgress.failed.length > 0 && (
                      <>
                        {" "}&middot;{" "}
                        <strong className="text-red-600">
                          {deleteProgress.failed.length} failed
                        </strong>
                      </>
                    )}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                  <div
                    className="h-full bg-red-600 transition-all duration-200"
                    style={{
                      width: `${Math.round(
                        (deleteProgress.processed / Math.max(1, deleteProgress.total)) * 100
                      )}%`,
                    }}
                  />
                </div>
                {deleteProgress.failed.length > 0 && (
                  <div className="max-h-40 overflow-y-auto rounded border border-red-500/30 bg-red-500/5 p-2 space-y-1">
                    {deleteProgress.failed.map((f) => (
                      <div key={f.bcProductId} className="text-[11px] text-red-700 dark:text-red-400">
                        <strong>{f.name}</strong> ({f.sku || `#${f.bcProductId}`}): {f.error}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : deletePreview ? (
              <div className="space-y-3">
                <p className="text-muted-foreground">
                  This will{" "}
                  <strong className="text-red-600 dark:text-red-400">
                    permanently delete {formatNumber(deletePreview.totalCount)} product(s)
                  </strong>{" "}
                  from BigCommerce and remove them from the local cache.
                  {deleteScope === "filtered" &&
                    " This applies to the full filtered dataset, not just the current page."}
                </p>

                {deletePreview.sample.length > 0 && (
                  <div className="max-h-44 overflow-y-auto rounded border border-border bg-background divide-y divide-border">
                    {deletePreview.sample.map((p) => (
                      <div key={p.bcProductId} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="truncate font-medium">{p.name}</span>
                        <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                          {p.sku || `#${p.bcProductId}`}
                        </span>
                      </div>
                    ))}
                    {deletePreview.totalCount > deletePreview.sample.length && (
                      <div className="px-3 py-1.5 text-[11px] text-muted-foreground text-center">
                        ...and {formatNumber(deletePreview.totalCount - deletePreview.sample.length)} more product(s)
                      </div>
                    )}
                  </div>
                )}

                {deletePreview.totalCount > 0 && (
                  <label className="flex items-start gap-2 rounded border border-red-500/30 bg-red-500/5 p-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deleteConfirmed}
                      onChange={(e) => setDeleteConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm I want to permanently delete these{" "}
                      <strong>{formatNumber(deletePreview.totalCount)}</strong>{" "}
                      product(s) from BigCommerce.
                    </span>
                  </label>
                )}
              </div>
            ) : null}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              {deleteProgress && deleteProgress.failed.length > 0 && !deleting && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void executeBulkDelete(
                      deleteProgress.failed.map((f) => f.bcProductId)
                    )
                  }
                >
                  Retry Failed ({deleteProgress.failed.length})
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={deleting}
                onClick={() => setDeleteModalOpen(false)}
              >
                {deleteProgress ? "Close" : "Cancel"}
              </Button>
              {!deleteProgress && deletePreview && deletePreview.totalCount > 0 && (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!deleteConfirmed || deleting}
                  onClick={() => void executeBulkDelete(deletePreview.productIds)}
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Permanently Delete ({formatNumber(deletePreview.totalCount)})
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
