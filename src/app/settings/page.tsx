"use client";

import * as React from "react";
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Database,
  Store,
  AlertTriangle,
  Play,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_IMAGE_PROCESSING_SETTINGS,
  type ImageOutputFormat,
  type ImageProcessingSettings,
} from "@/lib/image-processing/types";
import type { SizeTerminologyMapping } from "@/lib/pricing-app/size-matcher";
import { formatDateTime, formatNumber } from "@/lib/utils";
import { CategoryRulesManager } from "@/components/settings/category-rules-manager";

interface HealthResponse {
  ok: boolean;
  database: { ok: boolean; error: string | null };
  bigcommerce: {
    configured: boolean;
    ok: boolean;
    store: {
      name: string;
      domain: string;
      currency?: string;
      planName?: string;
      status?: string;
    } | null;
    error: string | null;
  };
  timestamp: string;
}

interface SyncStatusResponse {
  counts: {
    products: number;
    variants: number;
    images: number;
    brands: number;
    categories: number;
  };
  recentLogs: Array<{
    id: string;
    syncType: string;
    status: string;
    productsSynced: number;
    variantsSynced: number;
    imagesSynced: number;
    brandsSynced: number;
    categoriesSynced: number;
    errorMessage: string | null;
    startedAt: string;
    completedAt: string | null;
  }>;
}

export default function SettingsPage() {
  const [health, setHealth] = React.useState<HealthResponse | null>(null);
  const [status, setStatus] = React.useState<SyncStatusResponse | null>(null);
  const [loadingHealth, setLoadingHealth] = React.useState(true);
  const [syncing, setSyncing] = React.useState(false);
  const [syncProgress, setSyncProgress] = React.useState<{
    page: number;
    totalPages: number;
    productsSynced: number;
    totalProducts: number;
  } | null>(null);
  const [syncError, setSyncError] = React.useState<string | null>(null);
  const [prefs, setPrefs] = React.useState<{
    defaultPageSize: number;
    syncBatchSize: number;
    skipConflictsByDefault: boolean;
    imageProcessing: ImageProcessingSettings;
  }>({
    defaultPageSize: 100,
    syncBatchSize: 50,
    skipConflictsByDefault: true,
    imageProcessing: { ...DEFAULT_IMAGE_PROCESSING_SETTINGS },
  });
  const [savingPrefs, setSavingPrefs] = React.useState(false);
  const [prefsSavedMsg, setPrefsSavedMsg] = React.useState<string | null>(null);
  const [savingImgPrefs, setSavingImgPrefs] = React.useState(false);
  const [imgPrefsSavedMsg, setImgPrefsSavedMsg] = React.useState<string | null>(null);
  const [terminology, setTerminology] = React.useState<SizeTerminologyMapping[]>([]);
  const [termCode, setTermCode] = React.useState("");
  const [termReplacement, setTermReplacement] = React.useState("");
  const [editingTermId, setEditingTermId] = React.useState<string | null>(null);
  const [savingTerm, setSavingTerm] = React.useState(false);

  const loadAll = React.useCallback(async () => {
    setLoadingHealth(true);
    try {
      const [hRes, sRes, pRes, tRes] = await Promise.all([
        fetch("/api/health", { cache: "no-store" }),
        fetch("/api/sync/status", { cache: "no-store" }),
        fetch("/api/preferences", { cache: "no-store" }),
        fetch("/api/size-sync/terminology", { cache: "no-store" }),
      ]);
      if (hRes.ok) {
        setHealth(await hRes.json());
      }
      if (sRes.ok) {
        setStatus(await sRes.json());
      }
      if (pRes.ok) {
        const pJson = await pRes.json();
        if (pJson.preferences) {
          setPrefs({
            defaultPageSize: pJson.preferences.defaultPageSize ?? 100,
            syncBatchSize: pJson.preferences.syncBatchSize ?? 50,
            skipConflictsByDefault: pJson.preferences.skipConflictsByDefault ?? true,
            imageProcessing: {
              ...DEFAULT_IMAGE_PROCESSING_SETTINGS,
              ...(pJson.preferences.imageProcessing ?? {}),
            },
          });
        }
      }
      if (tRes.ok) {
        const tJson = await tRes.json();
        setTerminology(tJson.mappings ?? []);
      }
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    setPrefsSavedMsg(null);
    try {
      const res = await fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prefs),
      });
      if (res.ok) setPrefsSavedMsg("Preferences saved.");
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSaveImgPrefs = async () => {
    setSavingImgPrefs(true);
    setImgPrefsSavedMsg(null);
    try {
      const res = await fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageProcessing: prefs.imageProcessing }),
      });
      if (res.ok) setImgPrefsSavedMsg("Image processing settings saved.");
    } finally {
      setSavingImgPrefs(false);
    }
  };

  const handleSaveTerminology = async (mapping?: Partial<SizeTerminologyMapping>) => {
    const code = (mapping?.code ?? termCode).trim();
    const replacement = (mapping?.replacement ?? termReplacement).trim();
    if (!code || !replacement) return;
    setSavingTerm(true);
    try {
      const res = await fetch("/api/size-sync/terminology", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: mapping?.id ?? editingTermId ?? undefined,
          code,
          replacement,
          enabled: mapping?.enabled ?? true,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        setTerminology(json.mappings ?? []);
        if (!mapping) {
          setTermCode("");
          setTermReplacement("");
          setEditingTermId(null);
        }
      }
    } finally {
      setSavingTerm(false);
    }
  };

  const handleDeleteTerminology = async (id: string) => {
    const res = await fetch(
      `/api/size-sync/terminology?id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const json = await res.json();
      setTerminology(json.mappings ?? []);
    }
  };

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFullSync = async () => {
    setSyncing(true);
    setSyncError(null);
    setSyncProgress({
      page: 1,
      totalPages: 1,
      productsSynced: 0,
      totalProducts: 0,
    });

    try {
      let page = 1;
      let syncLogId: string | undefined;
      let totalSynced = 0;

      while (true) {
        const res = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ page, limit: 50, syncLogId }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || `Sync failed with HTTP ${res.status}`);
        }

        syncLogId = data.syncLogId;
        totalSynced += data.productsSyncedInStep ?? 0;

        setSyncProgress({
          page: data.page,
          totalPages: data.totalPages,
          productsSynced: totalSynced,
          totalProducts: data.totalProducts,
        });

        if (!data.hasMore || !data.nextPage) {
          break;
        }
        page = data.nextPage;
      }

      await loadAll();
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Catalog sync failed");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">
            Settings &amp; Store Synchronization
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Verify Supabase PostgreSQL and BigCommerce API connectivity, and
            synchronize your Genesis Nutrition catalog.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadAll()}
          disabled={loadingHealth || syncing}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingHealth ? "animate-spin" : ""}`}
          />
          Refresh Status
        </Button>
      </div>

      {/* Connection Health Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Store className="h-4 w-4 text-primary" />
              BigCommerce Store Connection
            </CardTitle>
            {health?.bigcommerce.ok ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" /> Connected
              </Badge>
            ) : (
              <Badge variant="destructive">
                <XCircle className="h-3 w-3" /> Disconnected
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {health?.bigcommerce.ok && health.bigcommerce.store ? (
              <div className="grid grid-cols-2 gap-y-1.5">
                <span className="text-muted-foreground">Store Name</span>
                <span className="font-medium">
                  {health.bigcommerce.store.name}
                </span>
                <span className="text-muted-foreground">Domain</span>
                <span className="font-mono">
                  {health.bigcommerce.store.domain}
                </span>
                <span className="text-muted-foreground">Currency</span>
                <span>{health.bigcommerce.store.currency ?? "USD"}</span>
                <span className="text-muted-foreground">Plan</span>
                <span>{health.bigcommerce.store.planName ?? "—"}</span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">BigCommerce API not connected</p>
                  <p className="mt-0.5 text-[11px] opacity-90">
                    {health?.bigcommerce.error ??
                      "Configure BIGCOMMERCE_STORE_HASH and BIGCOMMERCE_ACCESS_TOKEN in .env."}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              Supabase PostgreSQL Cache
            </CardTitle>
            {health?.database.ok ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3 w-3" /> Connected
              </Badge>
            ) : (
              <Badge variant="destructive">
                <XCircle className="h-3 w-3" /> Error
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {health?.database.ok ? (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-md bg-surface-muted p-2.5">
                  <div className="text-[11px] text-muted-foreground">
                    Products
                  </div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatNumber(status?.counts.products)}
                  </div>
                </div>
                <div className="rounded-md bg-surface-muted p-2.5">
                  <div className="text-[11px] text-muted-foreground">
                    Variants
                  </div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatNumber(status?.counts.variants)}
                  </div>
                </div>
                <div className="rounded-md bg-surface-muted p-2.5">
                  <div className="text-[11px] text-muted-foreground">
                    Images
                  </div>
                  <div className="text-base font-semibold mt-0.5">
                    {formatNumber(status?.counts.images)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-500/5 p-3 text-red-700 dark:text-red-400">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">Database unreachable</p>
                  <p className="mt-0.5 text-[11px] opacity-90">
                    {health?.database.error ??
                      "Configure DATABASE_URL and DIRECT_URL in .env and run prisma migrate deploy."}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Sync Trigger Card */}
      <Card>
        <CardHeader>
          <CardTitle>Catalog Synchronization</CardTitle>
          <Button
            onClick={() => void handleFullSync()}
            disabled={syncing || !health?.ok}
            size="sm"
          >
            <Play className="h-3.5 w-3.5" />
            {syncing ? "Syncing Catalog..." : "Sync Full Catalog Now"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <p className="text-muted-foreground">
            BigCommerce remains the source of truth. Synchronization paginates
            through Products, Variants, Images, Brands, and Categories in
            bounded batches and updates the Supabase PostgreSQL cache.
          </p>

          {syncProgress && (
            <div className="space-y-1.5 rounded-md border border-border bg-surface-muted p-3">
              <div className="flex items-center justify-between font-medium">
                <span>
                  Syncing page {syncProgress.page} of {syncProgress.totalPages}
                </span>
                <span>
                  {formatNumber(syncProgress.productsSynced)} /{" "}
                  {formatNumber(syncProgress.totalProducts)} products
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-border">
                <div
                  className="h-full bg-primary transition-all duration-200"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (syncProgress.page /
                          Math.max(1, syncProgress.totalPages)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}

          {syncError && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 p-3 text-red-700 dark:text-red-400">
              <strong>Sync Error:</strong> {syncError}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Application Preferences */}
      <Card>
        <CardHeader>
          <CardTitle>Application Preferences</CardTitle>
          <Button
            size="sm"
            variant="outline"
            disabled={savingPrefs}
            onClick={() => void handleSavePrefs()}
          >
            {savingPrefs ? "Saving..." : "Save Preferences"}
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1">
            <label className="font-medium block">Default Editor Page Size</label>
            <select
              value={prefs.defaultPageSize}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  defaultPageSize: Number(e.target.value),
                }))
              }
              className="h-8 w-full rounded border border-border bg-background px-2"
            >
              <option value={50}>50 products</option>
              <option value={100}>100 products</option>
              <option value={250}>250 products</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="font-medium block">Sync Batch Size</label>
            <select
              value={prefs.syncBatchSize}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  syncBatchSize: Number(e.target.value),
                }))
              }
              className="h-8 w-full rounded border border-border bg-background px-2"
            >
              <option value={25}>25 per request</option>
              <option value={50}>50 per request</option>
              <option value={100}>100 per request</option>
            </select>
          </div>
          <div className="flex items-center gap-2 pt-5">
            <input
              id="skip-conflicts"
              type="checkbox"
              checked={prefs.skipConflictsByDefault}
              onChange={(e) =>
                setPrefs((p) => ({
                  ...p,
                  skipConflictsByDefault: e.target.checked,
                }))
              }
            />
            <label htmlFor="skip-conflicts" className="cursor-pointer">
              Skip external conflicts by default
            </label>
          </div>
          {prefsSavedMsg && (
            <div className="md:col-span-3 text-emerald-600 dark:text-emerald-400">
              {prefsSavedMsg}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Image Processing Settings */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Image Processing Settings</CardTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Automatically convert product images before uploading to BigCommerce.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            disabled={savingImgPrefs}
            onClick={() => void handleSaveImgPrefs()}
          >
            {savingImgPrefs ? "Saving..." : "Save Image Settings"}
          </Button>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="font-medium block">Default Output Format</label>
              <select
                value={prefs.imageProcessing.defaultFormat}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    imageProcessing: {
                      ...p.imageProcessing,
                      defaultFormat: e.target.value as ImageOutputFormat,
                    },
                  }))
                }
                className="h-8 w-full rounded border border-border bg-background px-2"
              >
                <option value="webp">WebP (Recommended — smallest &amp; transparency)</option>
                <option value="jpeg">JPEG (Universal, no transparency)</option>
                <option value="png">PNG (Lossless, larger files)</option>
              </select>
              <p className="text-[11px] text-muted-foreground">
                WebP provides smaller files with full transparency support.
              </p>
            </div>

            <div className="space-y-1">
              <label className="font-medium block">
                Image Quality ({prefs.imageProcessing.quality}%)
              </label>
              <input
                type="range"
                min={10}
                max={100}
                value={prefs.imageProcessing.quality}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    imageProcessing: {
                      ...p.imageProcessing,
                      quality: Number(e.target.value),
                    },
                  }))
                }
                className="w-full accent-primary mt-2"
              />
              <p className="text-[11px] text-muted-foreground">
                Applied to WebP and JPEG exports (default 85%).
              </p>
            </div>

            <div className="space-y-1">
              <label className="font-medium block">
                JPEG Flattening Background
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={prefs.imageProcessing.jpegBackgroundColor}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      imageProcessing: {
                        ...p.imageProcessing,
                        jpegBackgroundColor: e.target.value,
                      },
                    }))
                  }
                  className="h-8 w-12 rounded border border-border bg-background p-0.5 cursor-pointer"
                />
                <input
                  type="text"
                  value={prefs.imageProcessing.jpegBackgroundColor}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      imageProcessing: {
                        ...p.imageProcessing,
                        jpegBackgroundColor: e.target.value,
                      },
                    }))
                  }
                  className="h-8 flex-1 rounded border border-border bg-background px-2 font-mono"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                Fill color when transparent images are converted to JPEG.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-border">
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.imageProcessing.preserveTransparency}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      imageProcessing: {
                        ...p.imageProcessing,
                        preserveTransparency: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="font-medium">
                  Preserve transparency when format supports it (WebP / PNG)
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.imageProcessing.preserveOriginalFiles}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      imageProcessing: {
                        ...p.imageProcessing,
                        preserveOriginalFiles: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="font-medium">
                  Preserve original source files during editing &amp; processing
                </span>
              </label>
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={prefs.imageProcessing.preserveOriginalDimensions}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      imageProcessing: {
                        ...p.imageProcessing,
                        preserveOriginalDimensions: e.target.checked,
                      },
                    }))
                  }
                />
                <span className="font-medium">
                  Preserve original image dimensions (disable automatic resizing)
                </span>
              </label>

              {!prefs.imageProcessing.preserveOriginalDimensions && (
                <div className="flex items-center gap-2 pl-5">
                  <label className="text-muted-foreground">Max Width:</label>
                  <input
                    type="number"
                    min={64}
                    max={10000}
                    value={prefs.imageProcessing.maxWidth}
                    onChange={(e) =>
                      setPrefs((p) => ({
                        ...p,
                        imageProcessing: {
                          ...p.imageProcessing,
                          maxWidth: Number(e.target.value) || 2048,
                        },
                      }))
                    }
                    className="h-7 w-20 rounded border border-border bg-background px-2 font-mono"
                  />
                  <label className="text-muted-foreground">Max Height:</label>
                  <input
                    type="number"
                    min={64}
                    max={10000}
                    value={prefs.imageProcessing.maxHeight}
                    onChange={(e) =>
                      setPrefs((p) => ({
                        ...p,
                        imageProcessing: {
                          ...p.imageProcessing,
                          maxHeight: Number(e.target.value) || 2048,
                        },
                      }))
                    }
                    className="h-7 w-20 rounded border border-border bg-background px-2 font-mono"
                  />
                  <span className="text-[11px] text-muted-foreground">px</span>
                </div>
              )}
            </div>
          </div>

          {imgPrefsSavedMsg && (
            <div className="text-emerald-600 dark:text-emerald-400">
              {imgPrefsSavedMsg}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Size Sync Terminology */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Size Sync Terminology</CardTitle>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Define how Pricing App size abbreviations (e.g.{" "}
              <code className="font-mono">60VCP</code>) are displayed in
              proposed BigCommerce product names (e.g.{" "}
              <code className="font-mono">60 Veggie Capsules</code>). Regenerate
              Size Sync preview after changing mappings.
            </p>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <label className="font-medium block">Code</label>
              <input
                value={termCode}
                onChange={(e) => setTermCode(e.target.value)}
                placeholder="e.g. VCP"
                className="h-8 w-32 rounded border border-border bg-background px-2 font-mono uppercase"
              />
            </div>
            <div className="space-y-1 flex-1 min-w-[200px]">
              <label className="font-medium block">Replacement Text</label>
              <input
                value={termReplacement}
                onChange={(e) => setTermReplacement(e.target.value)}
                placeholder="e.g. Veggie Capsules"
                className="h-8 w-full rounded border border-border bg-background px-2"
              />
            </div>
            <Button
              size="sm"
              disabled={savingTerm || !termCode.trim() || !termReplacement.trim()}
              onClick={() => void handleSaveTerminology()}
            >
              {editingTermId ? "Update Mapping" : "Add Mapping"}
            </Button>
            {editingTermId && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditingTermId(null);
                  setTermCode("");
                  setTermReplacement("");
                }}
              >
                Cancel
              </Button>
            )}
          </div>

          {terminology.length === 0 ? (
            <p className="text-muted-foreground py-2">
              No terminology mappings configured yet. Unrecognized size
              descriptions are preserved exactly as supplied by the Pricing App.
            </p>
          ) : (
            <div className="overflow-x-auto rounded border border-border">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 w-20">Enabled</th>
                    <th className="px-3 py-2 w-32">Code</th>
                    <th className="px-3 py-2">Replacement</th>
                    <th className="px-3 py-2 w-36 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {terminology.map((m) => (
                    <tr key={m.id} className="hover:bg-surface-muted/40">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={m.enabled}
                          onChange={(e) =>
                            void handleSaveTerminology({
                              ...m,
                              enabled: e.target.checked,
                            })
                          }
                          className="cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold">
                        {m.code}
                      </td>
                      <td className="px-3 py-2">{m.replacement}</td>
                      <td className="px-3 py-2 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTermId(m.id);
                            setTermCode(m.code);
                            setTermReplacement(m.replacement);
                          }}
                          className="text-primary hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTerminology(m.id)}
                          className="text-red-600 hover:underline cursor-pointer"
                        >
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

      {/* Category Suggestion Rules */}
      <CategoryRulesManager />

      {/* Recent Sync Logs */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Synchronization Logs</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="border-b border-border bg-surface-muted/60 text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Started</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Products</th>
                  <th className="px-4 py-2.5 text-right">Variants</th>
                  <th className="px-4 py-2.5 text-right">Images</th>
                  <th className="px-4 py-2.5 text-right">Brands</th>
                  <th className="px-4 py-2.5 text-right">Categories</th>
                  <th className="px-4 py-2.5">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {status?.recentLogs && status.recentLogs.length > 0 ? (
                  status.recentLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-surface-muted/40">
                      <td className="px-4 py-2 whitespace-nowrap">
                        {formatDateTime(log.startedAt)}
                      </td>
                      <td className="px-4 py-2">
                        <Badge
                          variant={
                            log.status === "COMPLETED"
                              ? "success"
                              : log.status === "FAILED"
                                ? "destructive"
                                : "warning"
                          }
                        >
                          {log.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {formatNumber(log.productsSynced)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {formatNumber(log.variantsSynced)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {formatNumber(log.imagesSynced)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {formatNumber(log.brandsSynced)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">
                        {formatNumber(log.categoriesSynced)}
                      </td>
                      <td className="px-4 py-2 text-red-600 dark:text-red-400 max-w-xs truncate">
                        {log.errorMessage ?? "—"}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-6 text-center text-muted-foreground"
                    >
                      No synchronization runs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
