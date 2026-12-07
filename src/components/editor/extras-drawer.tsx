"use client";

import * as React from "react";
import { X, Plus, Trash2, Loader2, Tag, Code2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CustomField {
  id: number;
  name: string;
  value: string;
}

interface Metafield {
  id: number;
  namespace: string;
  key: string;
  value: string;
  permission_set: string;
}

interface ExtrasDrawerProps {
  productId: number | null;
  productName: string;
  onClose: () => void;
}

export function ExtrasDrawer({
  productId,
  productName,
  onClose,
}: ExtrasDrawerProps) {
  const [loading, setLoading] = React.useState(false);
  const [customFields, setCustomFields] = React.useState<CustomField[]>([]);
  const [metafields, setMetafields] = React.useState<Metafield[]>([]);
  const [error, setError] = React.useState<string | null>(null);

  const [newCfName, setNewCfName] = React.useState("");
  const [newCfValue, setNewCfValue] = React.useState("");

  const [newMfNamespace, setNewMfNamespace] = React.useState("genesis");
  const [newMfKey, setNewMfKey] = React.useState("");
  const [newMfValue, setNewMfValue] = React.useState("");

  const loadExtras = React.useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${productId}/extras`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load");
      setCustomFields(json.customFields ?? []);
      setMetafields(json.metafields ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [productId]);

  React.useEffect(() => {
    void loadExtras();
  }, [loadExtras]);

  const runAction = async (payload: Record<string, unknown>) => {
    if (!productId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${productId}/extras`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Operation failed");
      setCustomFields(json.customFields ?? []);
      setMetafields(json.metafields ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setLoading(false);
    }
  };

  if (!productId) return null;

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl">
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold truncate">{productName}</h3>
          <p className="text-[11px] text-muted-foreground font-mono">
            Product #{productId} — Custom Fields &amp; Metafields
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6 text-xs">
        {loading && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Syncing with BigCommerce...
          </div>
        )}
        {error && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 p-2.5 text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Custom Fields */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <Tag className="h-3.5 w-3.5 text-primary" />
            Custom Fields ({customFields.length})
          </div>
          <div className="space-y-1.5">
            {customFields.map((cf) => (
              <div
                key={cf.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/50 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="font-medium">{cf.name}:</span>{" "}
                  <span className="text-muted-foreground">{cf.value}</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0 text-destructive"
                  onClick={() =>
                    void runAction({
                      action: "deleteCustomField",
                      customFieldId: cf.id,
                    })
                  }
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5">
            <input
              value={newCfName}
              onChange={(e) => setNewCfName(e.target.value)}
              placeholder="Name"
              className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs"
            />
            <input
              value={newCfValue}
              onChange={(e) => setNewCfValue(e.target.value)}
              placeholder="Value"
              className="h-7 flex-1 rounded border border-border bg-background px-2 text-xs"
            />
            <Button
              size="sm"
              className="h-7 px-2"
              disabled={!newCfName.trim() || loading}
              onClick={() => {
                void runAction({
                  action: "createCustomField",
                  name: newCfName.trim(),
                  value: newCfValue,
                });
                setNewCfName("");
                setNewCfValue("");
              }}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Metafields */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-1.5 font-semibold">
            <Code2 className="h-3.5 w-3.5 text-primary" />
            Metafields ({metafields.length})
          </div>
          <div className="space-y-1.5">
            {metafields.map((mf) => (
              <div
                key={mf.id}
                className="flex items-center justify-between gap-2 rounded-md border border-border bg-surface-muted/50 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[10px] text-muted-foreground">
                    {mf.namespace}.{mf.key}
                  </div>
                  <div className="truncate">{mf.value}</div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 shrink-0 text-destructive"
                  onClick={() =>
                    void runAction({
                      action: "deleteMetafield",
                      metafieldId: mf.id,
                    })
                  }
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <input
              value={newMfNamespace}
              onChange={(e) => setNewMfNamespace(e.target.value)}
              placeholder="Namespace"
              className="h-7 rounded border border-border bg-background px-2 text-xs"
            />
            <input
              value={newMfKey}
              onChange={(e) => setNewMfKey(e.target.value)}
              placeholder="Key"
              className="h-7 rounded border border-border bg-background px-2 text-xs"
            />
            <div className="flex gap-1">
              <input
                value={newMfValue}
                onChange={(e) => setNewMfValue(e.target.value)}
                placeholder="Value"
                className="h-7 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs"
              />
              <Button
                size="sm"
                className="h-7 px-2"
                disabled={!newMfNamespace.trim() || !newMfKey.trim() || loading}
                onClick={() => {
                  void runAction({
                    action: "createMetafield",
                    permission_set: "read_and_sf_access",
                    namespace: newMfNamespace.trim(),
                    key: newMfKey.trim(),
                    value: newMfValue,
                  });
                  setNewMfKey("");
                  setNewMfValue("");
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
