"use client";

import * as React from "react";
import Link from "next/link";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ImageOff,
  ExternalLink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/utils";

interface ProductRow {
  bcProductId: number;
  name: string;
  sku: string;
  price: number;
  costPrice: number;
  salePrice: number;
  inventoryLevel: number;
  brandId: number | null;
  brandName: string | null;
  isVisible: boolean;
  bcDateModified: string | null;
  images: Array<{
    bcImageId: number;
    urlTiny: string;
    urlThumbnail: string;
    isThumbnail: boolean;
  }>;
  variants: Array<{
    bcVariantId: number;
    sku: string;
  }>;
}

interface ProductsApiResponse {
  items: ProductRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  meta: {
    brands: Array<{ bcBrandId: number; name: string }>;
  };
}

export default function ProductEditorPage() {
  const [search, setSearch] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [brandId, setBrandId] = React.useState("all");
  const [visibility, setVisibility] = React.useState("all");
  const [imageFilter, setImageFilter] = React.useState("all");
  const [page, setPage] = React.useState(1);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [data, setData] = React.useState<ProductsApiResponse | null>(null);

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
        pageSize: "50",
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
      if (!res.ok) {
        throw new Error(json.error || "Failed to load products");
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, brandId, visibility, imageFilter]);

  React.useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name, brand, or ID..."
              className="h-8 w-64 rounded-md border border-border bg-background pl-8 pr-3 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <select
            value={brandId}
            onChange={(e) => {
              setBrandId(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="all">All Brands</option>
            {data?.meta.brands.map((b) => (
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
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="all">All Visibility</option>
            <option value="visible">Visible Only</option>
            <option value="hidden">Hidden Only</option>
          </select>

          <select
            value={imageFilter}
            onChange={(e) => {
              setImageFilter(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-background px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <option value="all">All Images</option>
            <option value="none">Missing Images</option>
            <option value="has">Has Images</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="primary">
            Phase 1 Browser &middot; {formatNumber(data?.pagination.total ?? 0)}{" "}
            products
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchProducts()}
            disabled={loading}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            />
            Reload
          </Button>
        </div>
      </div>

      {/* Table Area */}
      <div className="flex-1 overflow-auto">
        {error ? (
          <div className="p-6 text-center text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead className="sticky top-0 z-10 border-b border-border bg-surface-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2 w-12">Img</th>
                <th className="px-3 py-2 w-20">BC ID</th>
                <th className="px-3 py-2 w-36">SKU</th>
                <th className="px-3 py-2">Product Name</th>
                <th className="px-3 py-2 w-40">Brand</th>
                <th className="px-3 py-2 w-24 text-right">Price</th>
                <th className="px-3 py-2 w-24 text-right">Cost</th>
                <th className="px-3 py-2 w-20 text-right">Stock</th>
                <th className="px-3 py-2 w-20 text-right">Variants</th>
                <th className="px-3 py-2 w-20 text-right">Images</th>
                <th className="px-3 py-2 w-24">Status</th>
                <th className="px-3 py-2 w-40">Modified</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {loading && !data ? (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    Loading Genesis Nutrition catalog...
                  </td>
                </tr>
              ) : data && data.items.length > 0 ? (
                data.items.map((p) => {
                  const thumb = p.images[0]?.urlTiny || p.images[0]?.urlThumbnail;
                  return (
                    <tr
                      key={p.bcProductId}
                      className="hover:bg-surface-muted/50 transition-colors"
                    >
                      <td className="px-3 py-1.5">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={p.name}
                            className="h-8 w-8 rounded border border-border object-cover bg-white"
                          />
                        ) : (
                          <div className="flex h-8 w-8 items-center justify-center rounded border border-border bg-surface-muted text-muted-foreground">
                            <ImageOff className="h-3.5 w-3.5" />
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-1.5 font-mono text-muted-foreground">
                        {p.bcProductId}
                      </td>
                      <td className="px-3 py-1.5 font-mono">
                        {p.sku || "—"}
                      </td>
                      <td className="px-3 py-1.5 font-medium max-w-md truncate">
                        {p.name}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground truncate max-w-[160px]">
                        {p.brandName ?? "—"}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">
                        {formatCurrency(p.price)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-muted-foreground">
                        {formatCurrency(p.costPrice)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">
                        {formatNumber(p.inventoryLevel)}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono text-muted-foreground">
                        {p.variants.length}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono">
                        {p.images.length}
                      </td>
                      <td className="px-3 py-1.5">
                        <Badge variant={p.isVisible ? "success" : "default"}>
                          {p.isVisible ? "Visible" : "Hidden"}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(p.bcDateModified)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-12 text-center text-muted-foreground"
                  >
                    <p className="font-medium text-foreground">
                      No products found in cache
                    </p>
                    <p className="mt-1">
                      If you haven&apos;t synced yet, open{" "}
                      <Link
                        href="/settings"
                        className="text-primary underline inline-flex items-center gap-0.5"
                      >
                        Settings <ExternalLink className="h-3 w-3" />
                      </Link>{" "}
                      to sync your BigCommerce catalog.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      {data && (
        <div className="flex items-center justify-between border-t border-border bg-surface px-4 py-2 text-xs text-muted-foreground">
          <span>
            Page {data.pagination.page} of {data.pagination.totalPages} (
            {formatNumber(data.pagination.total)} total products)
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= data.pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
