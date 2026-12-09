"use client";

import * as React from "react";
import {
  X,
  Undo2,
  Redo2,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Eye,
  Download,
  Save,
  Crop,
  Sliders,
  LayoutTemplate,
  Sparkles,
  Trash2,
  Plus,
  Check,
  Loader2,
  Eraser,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  DEFAULT_IMAGE_PROCESSING_SETTINGS,
  DEFAULT_IMAGE_TRANSFORM,
  ImageAdjustments,
  ImageOutputFormat,
  ImagePreset,
  ImageProcessingSettings,
  ImageStudioTemplate,
  ImageTransformState,
} from "@/lib/image-processing/types";
import {
  fetchImageFromUrl,
  loadImageProcessingSettings,
} from "@/lib/image-processing/convert";
import {
  BUILT_IN_PRESETS,
  computeOrientedDimensions,
  computeOutputDimensions,
  exportStudioImage,
  renderImageToCanvas,
} from "@/lib/image-processing/render";

export interface ImageStudioTarget {
  mode: "existing" | "new";
  filename: string;
  /** For mode === "new", pass File (or originalFile); for mode === "existing", pass imageUrl */
  file?: File;
  imageUrl?: string;
  bcImageId?: number;
}

export interface ImageStudioSaveResult {
  file: File;
  saveMode: "new" | "replace" | "apply";
  bcImageId?: number;
  outputFormat: ImageOutputFormat;
}

interface ImageStudioModalProps {
  open: boolean;
  target: ImageStudioTarget | null;
  onClose: () => void;
  onSave: (result: ImageStudioSaveResult) => Promise<void> | void;
}

interface HistorySnapshot {
  transform: ImageTransformState;
  adjustments: ImageAdjustments;
  bgRemoval: { enabled: boolean; tolerance: number };
  backgroundColor: string | null;
}

type StudioTab = "transform" | "adjust" | "templates" | "export";
type BgDisplay = "checker" | "white" | "black" | "blur";

const ASPECT_PRESETS: Array<{ label: string; value: string | null }> = [
  { label: "Free", value: null },
  { label: "1:1", value: "1:1" },
  { label: "4:3", value: "4:3" },
  { label: "3:4", value: "3:4" },
  { label: "16:9", value: "16:9" },
];

function parseAspectRatio(ratio: string | null | undefined): number | null {
  if (!ratio) return null;
  const parts = ratio.split(":").map((n) => Number.parseFloat(n.trim()));
  if (parts.length === 2 && parts[0] > 0 && parts[1] > 0) {
    return parts[0] / parts[1];
  }
  return null;
}

export function ImageStudioModal({
  open,
  target,
  onClose,
  onSave,
}: ImageStudioModalProps) {
  const [loadingSource, setLoadingSource] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [sourceImg, setSourceImg] = React.useState<HTMLImageElement | null>(null);
  const [sourceUrl, setSourceUrl] = React.useState<string | null>(null);
  const [sourceSizeBytes, setSourceSizeBytes] = React.useState<number>(0);

  const [tab, setTab] = React.useState<StudioTab>("transform");
  const [bgDisplay, setBgDisplay] = React.useState<BgDisplay>("checker");

  // Editing state
  const [transform, setTransform] = React.useState<ImageTransformState>({
    ...DEFAULT_IMAGE_TRANSFORM,
  });
  const [adjustments, setAdjustments] = React.useState<ImageAdjustments>({
    ...DEFAULT_IMAGE_ADJUSTMENTS,
  });
  const [bgRemoval, setBgRemoval] = React.useState({
    enabled: false,
    tolerance: 25,
  });
  const [backgroundColor, setBackgroundColor] = React.useState<string | null>(
    null
  );

  // Export settings
  const [appSettings, setAppSettings] = React.useState<ImageProcessingSettings>(
    DEFAULT_IMAGE_PROCESSING_SETTINGS
  );
  const [outputFormat, setOutputFormat] =
    React.useState<ImageOutputFormat>("webp");
  const [quality, setQuality] = React.useState<number>(85);

  // Undo / Redo history
  const [history, setHistory] = React.useState<HistorySnapshot[]>([]);
  const [historyIdx, setHistoryIdx] = React.useState<number>(-1);
  const [hasUnsavedEdits, setHasUnsavedEdits] = React.useState(false);

  // Viewing: Zoom & Pan & Compare
  const [zoom, setZoom] = React.useState<number>(1);
  const [pan, setPan] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = React.useState(false);
  const [spacePressed, setSpacePressed] = React.useState(false);
  const [comparingOriginal, setComparingOriginal] = React.useState(false);
  const panStartRef = React.useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );

  // Crop interactive mode
  const [cropMode, setCropMode] = React.useState(false);
  const [cropAspect, setCropAspect] = React.useState<string | null>(null);
  const [customAspectText, setCustomAspectText] = React.useState("4:5");
  const [draftCrop, setDraftCrop] = React.useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 });

  // Resize lock aspect
  const [lockAspect, setLockAspect] = React.useState(true);

  // Presets & Templates
  const [templates, setTemplates] = React.useState<ImageStudioTemplate[]>([]);
  const [customPresets, setCustomPresets] = React.useState<ImagePreset[]>([]);
  const [newPresetName, setNewPresetName] = React.useState("");
  const [templateFormOpen, setTemplateFormOpen] = React.useState(false);
  const [editingTemplateId, setEditingTemplateId] = React.useState<string | null>(
    null
  );
  const [tplName, setTplName] = React.useState("");
  const [tplAspect, setTplAspect] = React.useState("");
  const [tplMaxW, setTplMaxW] = React.useState("");
  const [tplMaxH, setTplMaxH] = React.useState("");
  const [tplBgColor, setTplBgColor] = React.useState("");
  const [confirmDeleteTplId, setConfirmDeleteTplId] = React.useState<
    string | null
  >(null);

  // Save state
  const [saving, setSaving] = React.useState(false);
  const [saveChoiceOpen, setSaveChoiceOpen] = React.useState(false);
  const [confirmReplace, setConfirmReplace] = React.useState(false);

  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const viewportRef = React.useRef<HTMLDivElement | null>(null);

  const pushHistory = React.useCallback(
    (
      nextTransform: ImageTransformState,
      nextAdj: ImageAdjustments,
      nextBgRemoval: { enabled: boolean; tolerance: number },
      nextBgColor: string | null
    ) => {
      const snap: HistorySnapshot = {
        transform: JSON.parse(JSON.stringify(nextTransform)),
        adjustments: { ...nextAdj },
        bgRemoval: { ...nextBgRemoval },
        backgroundColor: nextBgColor,
      };
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        return [...sliced, snap].slice(-30);
      });
      setHistoryIdx((prev) => Math.min(29, prev + 1));
      setHasUnsavedEdits(true);
    },
    [historyIdx]
  );

  const loadTemplatesAndPresets = React.useCallback(async () => {
    try {
      const res = await fetch("/api/image-templates", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setTemplates(json.templates ?? []);
        setCustomPresets(json.presets ?? []);
      }
    } catch {
      // ignore non-critical load error
    }
  }, []);

  // Load source image & settings when opened
  React.useEffect(() => {
    if (!open || !target) return;

    let cancelled = false;
    let createdObjUrl: string | null = null;

    const init = async () => {
      setLoadingSource(true);
      setLoadError(null);
      setSaveChoiceOpen(false);
      setConfirmReplace(false);
      setCropMode(false);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      setTransform({ ...DEFAULT_IMAGE_TRANSFORM });
      setAdjustments({ ...DEFAULT_IMAGE_ADJUSTMENTS });
      setBgRemoval({ enabled: false, tolerance: 25 });
      setBackgroundColor(null);
      setHasUnsavedEdits(false);

      const initialSnap: HistorySnapshot = {
        transform: { ...DEFAULT_IMAGE_TRANSFORM },
        adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
        bgRemoval: { enabled: false, tolerance: 25 },
        backgroundColor: null,
      };
      setHistory([initialSnap]);
      setHistoryIdx(0);

      try {
        const [settings] = await Promise.all([
          loadImageProcessingSettings(),
          loadTemplatesAndPresets(),
        ]);
        if (cancelled) return;
        setAppSettings(settings);
        setOutputFormat(settings.defaultFormat);
        setQuality(settings.quality);

        let fileToLoad = target.file;
        if (!fileToLoad && target.imageUrl) {
          fileToLoad = await fetchImageFromUrl(target.imageUrl);
        }
        if (!fileToLoad) {
          throw new Error("No image source provided.");
        }
        if (cancelled) return;

        setSourceSizeBytes(fileToLoad.size);
        createdObjUrl = URL.createObjectURL(fileToLoad);
        setSourceUrl(createdObjUrl);

        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Failed to decode image."));
          el.src = createdObjUrl!;
        });

        if (!cancelled) {
          setSourceImg(img);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to open image."
          );
        }
      } finally {
        if (!cancelled) setLoadingSource(false);
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (createdObjUrl) URL.revokeObjectURL(createdObjUrl);
      setSourceImg(null);
      setSourceUrl(null);
    };
  }, [open, target, loadTemplatesAndPresets]);

  // Render preview canvas whenever state changes
  React.useEffect(() => {
    if (!sourceImg || !canvasRef.current) return;
    if (comparingOriginal) {
      renderImageToCanvas(sourceImg, canvasRef.current, {
        transform: DEFAULT_IMAGE_TRANSFORM,
        adjustments: DEFAULT_IMAGE_ADJUSTMENTS,
        maxPreviewDimension: 1400,
      });
    } else {
      renderImageToCanvas(sourceImg, canvasRef.current, {
        transform,
        adjustments,
        backgroundColor,
        removeBackground: bgRemoval,
        maxPreviewDimension: 1400,
      });
    }
  }, [sourceImg, transform, adjustments, backgroundColor, bgRemoval, comparingOriginal]);

  const handleUndo = React.useCallback(() => {
    if (historyIdx <= 0) return;
    const prev = history[historyIdx - 1];
    setHistoryIdx(historyIdx - 1);
    setTransform(JSON.parse(JSON.stringify(prev.transform)));
    setAdjustments({ ...prev.adjustments });
    setBgRemoval({ ...prev.bgRemoval });
    setBackgroundColor(prev.backgroundColor);
  }, [history, historyIdx]);

  const handleRedo = React.useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const next = history[historyIdx + 1];
    setHistoryIdx(historyIdx + 1);
    setTransform(JSON.parse(JSON.stringify(next.transform)));
    setAdjustments({ ...next.adjustments });
    setBgRemoval({ ...next.bgRemoval });
    setBackgroundColor(next.backgroundColor);
  }, [history, historyIdx]);

  const handleResetAll = () => {
    const t = { ...DEFAULT_IMAGE_TRANSFORM };
    const a = { ...DEFAULT_IMAGE_ADJUSTMENTS };
    const b = { enabled: false, tolerance: 25 };
    setTransform(t);
    setAdjustments(a);
    setBgRemoval(b);
    setBackgroundColor(null);
    setCropMode(false);
    pushHistory(t, a, b, null);
  };

  // Keyboard shortcuts
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName)) {
        e.preventDefault();
        setSpacePressed(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
      if (e.key === "Escape" && !saveChoiceOpen) {
        onClose();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [open, handleUndo, handleRedo, onClose, saveChoiceOpen]);

  if (!open || !target) return null;

  const srcW = sourceImg?.naturalWidth || 0;
  const srcH = sourceImg?.naturalHeight || 0;
  const outDims = srcW && srcH ? computeOutputDimensions(srcW, srcH, transform) : { width: 0, height: 0 };

  const applyAspectCrop = (ratioStr: string | null) => {
    setCropAspect(ratioStr);
    const ratio = parseAspectRatio(ratioStr);
    if (!ratio || !srcW || !srcH) {
      setDraftCrop({ x: 0.05, y: 0.05, width: 0.9, height: 0.9 });
      return;
    }
    const oriented = computeOrientedDimensions(srcW, srcH, transform.rotateDeg);
    const imgRatio = oriented.width / oriented.height;
    let w = 0.85;
    let h = (w * imgRatio) / ratio;
    if (h > 0.9) {
      h = 0.85;
      w = (h * ratio) / imgRatio;
    }
    setDraftCrop({
      x: Math.max(0, (1 - w) / 2),
      y: Math.max(0, (1 - h) / 2),
      width: Math.min(1, w),
      height: Math.min(1, h),
    });
  };

  const commitCrop = () => {
    const nextT: ImageTransformState = {
      ...transform,
      crop: { ...draftCrop },
      resizeWidth: null,
      resizeHeight: null,
    };
    setTransform(nextT);
    setCropMode(false);
    pushHistory(nextT, adjustments, bgRemoval, backgroundColor);
  };

  const handleExportDownload = async () => {
    if (!sourceImg) return;
    const exported = await exportStudioImage(sourceImg, target.filename, {
      transform,
      adjustments,
      backgroundColor,
      removeBackground: bgRemoval,
      outputFormat,
      quality,
      jpegBackgroundColor: appSettings.jpegBackgroundColor,
    });
    const url = URL.createObjectURL(exported);
    const a = document.createElement("a");
    a.href = url;
    a.download = exported.name;
    a.click();
    URL.revokeObjectURL(url);
  };

  const executeSave = async (saveMode: "new" | "replace" | "apply") => {
    if (!sourceImg) return;
    setSaving(true);
    try {
      const exported = await exportStudioImage(sourceImg, target.filename, {
        transform,
        adjustments,
        backgroundColor,
        removeBackground: bgRemoval,
        outputFormat,
        quality,
        jpegBackgroundColor: appSettings.jpegBackgroundColor,
      });
      await onSave({
        file: exported,
        saveMode,
        bcImageId: target.bcImageId,
        outputFormat,
      });
      onClose();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to save image.");
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreset = async () => {
    if (!newPresetName.trim()) return;
    const res = await fetch("/api/image-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "preset",
        name: newPresetName.trim(),
        adjustments,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setCustomPresets(json.presets ?? []);
      setNewPresetName("");
    }
  };

  const handleSaveTemplate = async () => {
    if (!tplName.trim()) return;
    const res = await fetch("/api/image-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "template",
        id: editingTemplateId || undefined,
        name: tplName.trim(),
        aspectRatio: tplAspect.trim() || null,
        maxWidth: tplMaxW ? Number.parseInt(tplMaxW, 10) : null,
        maxHeight: tplMaxH ? Number.parseInt(tplMaxH, 10) : null,
        backgroundColor: tplBgColor.trim() || null,
        outputFormat,
        quality,
        adjustments,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      setTemplates(json.templates ?? []);
      setTemplateFormOpen(false);
      setEditingTemplateId(null);
      setTplName("");
    }
  };

  const applyTemplate = (tpl: ImageStudioTemplate) => {
    let nextCrop = transform.crop;
    if (tpl.aspectRatio && srcW && srcH) {
      const ratio = parseAspectRatio(tpl.aspectRatio);
      if (ratio) {
        const oriented = computeOrientedDimensions(srcW, srcH, transform.rotateDeg);
        const imgRatio = oriented.width / oriented.height;
        let w = 1;
        let h = imgRatio / ratio;
        if (h > 1) {
          h = 1;
          w = ratio / imgRatio;
        }
        nextCrop = {
          x: (1 - w) / 2,
          y: (1 - h) / 2,
          width: w,
          height: h,
        };
      }
    }

    let nextResizeW = transform.resizeWidth;
    let nextResizeH = transform.resizeHeight;
    if (tpl.maxWidth || tpl.maxHeight) {
      const baseDims = computeOutputDimensions(srcW, srcH, {
        ...transform,
        crop: nextCrop,
        resizeWidth: null,
        resizeHeight: null,
      });
      const mW = tpl.maxWidth || baseDims.width;
      const mH = tpl.maxHeight || baseDims.height;
      if (baseDims.width > mW || baseDims.height > mH) {
        const scale = Math.min(mW / baseDims.width, mH / baseDims.height);
        nextResizeW = Math.round(baseDims.width * scale);
        nextResizeH = Math.round(baseDims.height * scale);
      }
    }

    const nextTransform: ImageTransformState = {
      ...transform,
      crop: nextCrop,
      resizeWidth: nextResizeW,
      resizeHeight: nextResizeH,
    };
    const nextAdj: ImageAdjustments = {
      ...DEFAULT_IMAGE_ADJUSTMENTS,
      ...(tpl.adjustments as Partial<ImageAdjustments>),
    };
    const nextBg = tpl.backgroundColor ?? backgroundColor;

    setTransform(nextTransform);
    setAdjustments(nextAdj);
    setBackgroundColor(nextBg);
    if (tpl.outputFormat) setOutputFormat(tpl.outputFormat);
    if (tpl.quality) setQuality(tpl.quality);
    pushHistory(nextTransform, nextAdj, bgRemoval, nextBg);
  };

  const deleteTemplate = async (id: string) => {
    const res = await fetch(
      `/api/image-templates?kind=template&id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const json = await res.json();
      setTemplates(json.templates ?? []);
      setConfirmDeleteTplId(null);
    }
  };

  const bgStyle: React.CSSProperties =
    bgDisplay === "white"
      ? { backgroundColor: "#ffffff" }
      : bgDisplay === "black"
        ? { backgroundColor: "#0a0a0a" }
        : bgDisplay === "blur" && sourceUrl
          ? {
              backgroundImage: `url(${sourceUrl})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
            }
          : {
              backgroundImage:
                "linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
              backgroundSize: "16px 16px",
              backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
              backgroundColor: "#ffffff",
            };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-4 w-4 text-primary shrink-0" />
          <span className="font-semibold truncate max-w-[220px]">
            {target.filename}
          </span>
          {hasUnsavedEdits && (
            <Badge variant="warning">Unsaved edits</Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <Button
            size="sm"
            variant="ghost"
            disabled={historyIdx <= 0}
            onClick={handleUndo}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={historyIdx >= history.length - 1}
            onClick={handleRedo}
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={handleResetAll}
            title="Reset all edits"
          >
            Reset
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

          <Button
            size="sm"
            variant={comparingOriginal ? "secondary" : "outline"}
            onMouseDown={() => setComparingOriginal(true)}
            onMouseUp={() => setComparingOriginal(false)}
            onMouseLeave={() => setComparingOriginal(false)}
            onClick={() => setComparingOriginal((v) => !v)}
            title="Hold or click to compare with original"
          >
            <Eye className="h-3.5 w-3.5" />
            Compare Original
          </Button>

          <div className="h-4 w-px bg-border mx-1" />

          <Button
            size="sm"
            variant="outline"
            disabled={!sourceImg}
            onClick={() => void handleExportDownload()}
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>

          {target.mode === "existing" ? (
            <div className="relative">
              <Button
                size="sm"
                disabled={!sourceImg || saving}
                onClick={() => setSaveChoiceOpen((v) => !v)}
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save to Product
              </Button>
              {saveChoiceOpen && (
                <div className="absolute right-0 top-9 z-50 w-64 rounded-md border border-border bg-surface p-3 shadow-xl space-y-2">
                  <div className="font-semibold">Save Edited Image</div>
                  <p className="text-[11px] text-muted-foreground">
                    Choose whether to add this as a new gallery image or replace
                    the original.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full justify-start"
                    disabled={saving}
                    onClick={() => void executeSave("new")}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save as Additional Image
                  </Button>
                  {!confirmReplace ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full justify-start"
                      disabled={saving}
                      onClick={() => setConfirmReplace(true)}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Replace Original Image
                    </Button>
                  ) : (
                    <div className="rounded border border-red-500/30 bg-red-500/10 p-2 space-y-1.5">
                      <p className="text-[11px] text-red-700 dark:text-red-400">
                        Original will be deleted only after the edited version
                        uploads successfully.
                      </p>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1 h-7"
                          disabled={saving}
                          onClick={() => void executeSave("replace")}
                        >
                          Confirm Replace
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => setConfirmReplace(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <Button
              size="sm"
              disabled={!sourceImg || saving}
              onClick={() => void executeSave("apply")}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Apply &amp; Queue
            </Button>
          )}

          <Button size="icon" variant="ghost" onClick={onClose} title="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Sidebar */}
        <aside className="w-80 shrink-0 border-r border-border bg-surface flex flex-col">
          <div className="grid grid-cols-4 border-b border-border text-[11px]">
            {(
              [
                { id: "transform", label: "Crop", icon: Crop },
                { id: "adjust", label: "Adjust", icon: Sliders },
                { id: "templates", label: "Templates", icon: LayoutTemplate },
                { id: "export", label: "Export", icon: Download },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`flex flex-col items-center gap-1 py-2.5 border-b-2 transition-colors cursor-pointer ${
                    tab === t.id
                      ? "border-primary text-primary font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-4 text-xs">
            {tab === "transform" && (
              <>
                <div className="space-y-2">
                  <div className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                    Rotate &amp; Flip
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const next = {
                          ...transform,
                          rotateDeg: (transform.rotateDeg + 270) % 360,
                        };
                        setTransform(next);
                        pushHistory(next, adjustments, bgRemoval, backgroundColor);
                      }}
                      title="Rotate Left 90°"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const next = {
                          ...transform,
                          rotateDeg: (transform.rotateDeg + 90) % 360,
                        };
                        setTransform(next);
                        pushHistory(next, adjustments, bgRemoval, backgroundColor);
                      }}
                      title="Rotate Right 90°"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant={transform.flipH ? "secondary" : "outline"}
                      onClick={() => {
                        const next = { ...transform, flipH: !transform.flipH };
                        setTransform(next);
                        pushHistory(next, adjustments, bgRemoval, backgroundColor);
                      }}
                      title="Flip Horizontal"
                    >
                      <FlipHorizontal2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant={transform.flipV ? "secondary" : "outline"}
                      onClick={() => {
                        const next = { ...transform, flipV: !transform.flipV };
                        setTransform(next);
                        pushHistory(next, adjustments, bgRemoval, backgroundColor);
                      }}
                      title="Flip Vertical"
                    >
                      <FlipVertical2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>

                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between">
                      <span>Straighten</span>
                      <span className="font-mono">{transform.straightenDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      value={transform.straightenDeg}
                      onChange={(e) =>
                        setTransform((t) => ({
                          ...t,
                          straightenDeg: Number(e.target.value),
                        }))
                      }
                      onMouseUp={() =>
                        pushHistory(transform, adjustments, bgRemoval, backgroundColor)
                      }
                      className="w-full accent-primary"
                    />
                  </div>
                </div>

                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                      Crop
                    </span>
                    {transform.crop && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = { ...transform, crop: null };
                          setTransform(next);
                          pushHistory(next, adjustments, bgRemoval, backgroundColor);
                        }}
                        className="text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Clear crop
                      </button>
                    )}
                  </div>

                  {!cropMode ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        setCropMode(true);
                        setDraftCrop(
                          transform.crop ?? {
                            x: 0.05,
                            y: 0.05,
                            width: 0.9,
                            height: 0.9,
                          }
                        );
                      }}
                    >
                      <Crop className="h-3.5 w-3.5" />
                      Start Crop
                    </Button>
                  ) : (
                    <div className="space-y-2 rounded border border-border bg-surface-muted/40 p-2">
                      <div className="flex flex-wrap gap-1">
                        {ASPECT_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => applyAspectCrop(p.value)}
                            className={`rounded px-2 py-1 text-[11px] border cursor-pointer ${
                              cropAspect === p.value
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-background"
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1">
                        <input
                          value={customAspectText}
                          onChange={(e) => setCustomAspectText(e.target.value)}
                          placeholder="W:H (e.g. 4:5)"
                          className="h-7 flex-1 rounded border border-border bg-background px-2 text-[11px]"
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7"
                          onClick={() => applyAspectCrop(customAspectText)}
                        >
                          Set
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                        <label>
                          Left %
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={Math.round(draftCrop.x * 100)}
                            onChange={(e) =>
                              setDraftCrop((c) => ({
                                ...c,
                                x: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)),
                              }))
                            }
                            className="h-7 w-full rounded border border-border bg-background px-1.5"
                          />
                        </label>
                        <label>
                          Top %
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={Math.round(draftCrop.y * 100)}
                            onChange={(e) =>
                              setDraftCrop((c) => ({
                                ...c,
                                y: Math.min(0.9, Math.max(0, Number(e.target.value) / 100)),
                              }))
                            }
                            className="h-7 w-full rounded border border-border bg-background px-1.5"
                          />
                        </label>
                        <label>
                          Width %
                          <input
                            type="number"
                            min={5}
                            max={100}
                            value={Math.round(draftCrop.width * 100)}
                            onChange={(e) =>
                              setDraftCrop((c) => ({
                                ...c,
                                width: Math.min(1 - c.x, Math.max(0.05, Number(e.target.value) / 100)),
                              }))
                            }
                            className="h-7 w-full rounded border border-border bg-background px-1.5"
                          />
                        </label>
                        <label>
                          Height %
                          <input
                            type="number"
                            min={5}
                            max={100}
                            value={Math.round(draftCrop.height * 100)}
                            onChange={(e) =>
                              setDraftCrop((c) => ({
                                ...c,
                                height: Math.min(1 - c.y, Math.max(0.05, Number(e.target.value) / 100)),
                              }))
                            }
                            className="h-7 w-full rounded border border-border bg-background px-1.5"
                          />
                        </label>
                      </div>
                      <div className="flex gap-1.5">
                        <Button size="sm" className="flex-1 h-7" onClick={commitCrop}>
                          Apply Crop
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7"
                          onClick={() => setCropMode(false)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                      Resize Output
                    </span>
                    <label className="flex items-center gap-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={lockAspect}
                        onChange={(e) => setLockAspect(e.target.checked)}
                      />
                      Lock ratio
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-[11px] text-muted-foreground">Width (px)</span>
                      <input
                        type="number"
                        min={16}
                        max={10000}
                        value={transform.resizeWidth ?? outDims.width}
                        onChange={(e) => {
                          const w = Math.max(1, Number(e.target.value) || 1);
                          const ratio = outDims.width / Math.max(1, outDims.height);
                          const next = {
                            ...transform,
                            resizeWidth: w,
                            resizeHeight: lockAspect
                              ? Math.max(1, Math.round(w / ratio))
                              : transform.resizeHeight ?? outDims.height,
                          };
                          setTransform(next);
                        }}
                        onBlur={() =>
                          pushHistory(transform, adjustments, bgRemoval, backgroundColor)
                        }
                        className="h-7 w-full rounded border border-border bg-background px-2 font-mono"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] text-muted-foreground">Height (px)</span>
                      <input
                        type="number"
                        min={16}
                        max={10000}
                        value={transform.resizeHeight ?? outDims.height}
                        onChange={(e) => {
                          const h = Math.max(1, Number(e.target.value) || 1);
                          const ratio = outDims.width / Math.max(1, outDims.height);
                          const next = {
                            ...transform,
                            resizeHeight: h,
                            resizeWidth: lockAspect
                              ? Math.max(1, Math.round(h * ratio))
                              : transform.resizeWidth ?? outDims.width,
                          };
                          setTransform(next);
                        }}
                        onBlur={() =>
                          pushHistory(transform, adjustments, bgRemoval, backgroundColor)
                        }
                        className="h-7 w-full rounded border border-border bg-background px-2 font-mono"
                      />
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === "adjust" && (
              <>
                {/* Presets */}
                <div className="space-y-2">
                  <div className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                    Presets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[...BUILT_IN_PRESETS, ...customPresets].map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          const nextAdj = {
                            ...DEFAULT_IMAGE_ADJUSTMENTS,
                            ...preset.adjustments,
                          };
                          setAdjustments(nextAdj);
                          pushHistory(transform, nextAdj, bgRemoval, backgroundColor);
                        }}
                        className="rounded border border-border bg-background px-2 py-1 text-[11px] hover:border-primary cursor-pointer"
                      >
                        {preset.name}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Save current as preset..."
                      className="h-7 flex-1 rounded border border-border bg-background px-2 text-[11px]"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7"
                      disabled={!newPresetName.trim()}
                      onClick={() => void handleSavePreset()}
                    >
                      Save
                    </Button>
                  </div>
                </div>

                {/* Sliders */}
                <div className="space-y-2.5 border-t border-border pt-3">
                  {(
                    [
                      { key: "brightness", label: "Brightness", min: -100, max: 100 },
                      { key: "contrast", label: "Contrast", min: -100, max: 100 },
                      { key: "saturation", label: "Saturation", min: -100, max: 100 },
                      { key: "temperature", label: "Temperature", min: -100, max: 100 },
                      { key: "tint", label: "Tint", min: -100, max: 100 },
                      { key: "vibrance", label: "Vibrance", min: -100, max: 100 },
                      { key: "hue", label: "Hue", min: -180, max: 180 },
                      { key: "sharpen", label: "Sharpen", min: 0, max: 100 },
                      { key: "blur", label: "Blur", min: 0, max: 20 },
                      { key: "vignette", label: "Vignette", min: 0, max: 100 },
                    ] as const
                  ).map((s) => {
                    const val = adjustments[s.key] as number;
                    return (
                      <div key={s.key} className="space-y-0.5">
                        <div className="flex justify-between text-[11px]">
                          <span>{s.label}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono">{val}</span>
                            {val !== 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = { ...adjustments, [s.key]: 0 };
                                  setAdjustments(next);
                                  pushHistory(transform, next, bgRemoval, backgroundColor);
                                }}
                                className="text-[10px] text-primary hover:underline cursor-pointer"
                              >
                                reset
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={s.min}
                          max={s.max}
                          value={val}
                          onChange={(e) =>
                            setAdjustments((a) => ({
                              ...a,
                              [s.key]: Number(e.target.value),
                            }))
                          }
                          onMouseUp={() =>
                            pushHistory(transform, adjustments, bgRemoval, backgroundColor)
                          }
                          className="w-full accent-primary"
                        />
                      </div>
                    );
                  })}

                  <div className="flex flex-wrap gap-3 pt-1">
                    {(
                      [
                        { key: "grayscale", label: "Grayscale" },
                        { key: "sepia", label: "Sepia" },
                        { key: "invert", label: "Invert" },
                      ] as const
                    ).map((t) => (
                      <label key={t.key} className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                        <input
                          type="checkbox"
                          checked={adjustments[t.key]}
                          onChange={(e) => {
                            const next = { ...adjustments, [t.key]: e.target.checked };
                            setAdjustments(next);
                            pushHistory(transform, next, bgRemoval, backgroundColor);
                          }}
                        />
                        {t.label}
                      </label>
                    ))}
                  </div>
                </div>

                {/* Local Smart Background Removal */}
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Eraser className="h-3 w-3" />
                      Background Removal (Local)
                    </span>
                    <input
                      type="checkbox"
                      checked={bgRemoval.enabled}
                      onChange={(e) => {
                        const next = { ...bgRemoval, enabled: e.target.checked };
                        setBgRemoval(next);
                        pushHistory(transform, adjustments, next, backgroundColor);
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Removes uniform edge/white backgrounds locally in your
                    browser with transparency preserved.
                  </p>
                  {bgRemoval.enabled && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span>Tolerance</span>
                        <span className="font-mono">{bgRemoval.tolerance}</span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={80}
                        value={bgRemoval.tolerance}
                        onChange={(e) =>
                          setBgRemoval((b) => ({
                            ...b,
                            tolerance: Number(e.target.value),
                          }))
                        }
                        onMouseUp={() =>
                          pushHistory(transform, adjustments, bgRemoval, backgroundColor)
                        }
                        className="w-full accent-primary"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "templates" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[11px] uppercase tracking-wider text-muted-foreground">
                    Reusable Templates
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7"
                    onClick={() => {
                      setEditingTemplateId(null);
                      setTplName("");
                      setTplAspect(cropAspect || "");
                      setTplMaxW(transform.resizeWidth ? String(transform.resizeWidth) : "");
                      setTplMaxH(transform.resizeHeight ? String(transform.resizeHeight) : "");
                      setTplBgColor(backgroundColor || "");
                      setTemplateFormOpen((v) => !v);
                    }}
                  >
                    <Plus className="h-3 w-3" />
                    New
                  </Button>
                </div>

                {templateFormOpen && (
                  <div className="rounded border border-border bg-surface-muted/40 p-2.5 space-y-2">
                    <input
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="Template name (e.g. Square Product)"
                      className="h-7 w-full rounded border border-border bg-background px-2"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        value={tplAspect}
                        onChange={(e) => setTplAspect(e.target.value)}
                        placeholder="Aspect (e.g. 1:1)"
                        className="h-7 rounded border border-border bg-background px-2"
                      />
                      <input
                        value={tplBgColor}
                        onChange={(e) => setTplBgColor(e.target.value)}
                        placeholder="BG #ffffff"
                        className="h-7 rounded border border-border bg-background px-2 font-mono"
                      />
                      <input
                        value={tplMaxW}
                        onChange={(e) => setTplMaxW(e.target.value)}
                        placeholder="Max W (px)"
                        className="h-7 rounded border border-border bg-background px-2 font-mono"
                      />
                      <input
                        value={tplMaxH}
                        onChange={(e) => setTplMaxH(e.target.value)}
                        placeholder="Max H (px)"
                        className="h-7 rounded border border-border bg-background px-2 font-mono"
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Captures current adjustments, format ({outputFormat.toUpperCase()}), and quality ({quality}%).
                    </p>
                    <div className="flex gap-1.5">
                      <Button
                        size="sm"
                        className="flex-1 h-7"
                        disabled={!tplName.trim()}
                        onClick={() => void handleSaveTemplate()}
                      >
                        {editingTemplateId ? "Update" : "Save Template"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7"
                        onClick={() => setTemplateFormOpen(false)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {templates.length === 0 ? (
                  <p className="text-muted-foreground text-[11px] py-4 text-center">
                    No saved templates yet. Create one to reuse crop, resize,
                    adjustments, and export settings.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="rounded border border-border bg-background p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium truncate">{tpl.name}</span>
                          <div className="flex items-center gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => applyTemplate(tpl)}
                            >
                              Apply
                            </Button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTemplateId(tpl.id);
                                setTplName(tpl.name);
                                setTplAspect(tpl.aspectRatio ?? "");
                                setTplMaxW(tpl.maxWidth ? String(tpl.maxWidth) : "");
                                setTplMaxH(tpl.maxHeight ? String(tpl.maxHeight) : "");
                                setTplBgColor(tpl.backgroundColor ?? "");
                                setTemplateFormOpen(true);
                              }}
                              className="text-[11px] text-muted-foreground hover:text-foreground px-1 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTplId(tpl.id)}
                              className="text-muted-foreground hover:text-red-600 p-0.5 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="text-[10px] text-muted-foreground flex flex-wrap gap-2">
                          {tpl.aspectRatio && <span>Ratio: {tpl.aspectRatio}</span>}
                          {(tpl.maxWidth || tpl.maxHeight) && (
                            <span>
                              Max: {tpl.maxWidth ?? "∞"}×{tpl.maxHeight ?? "∞"}
                            </span>
                          )}
                          {tpl.outputFormat && (
                            <span>{tpl.outputFormat.toUpperCase()}</span>
                          )}
                        </div>
                        {confirmDeleteTplId === tpl.id && (
                          <div className="flex items-center justify-between rounded bg-red-500/10 px-2 py-1 text-[11px] text-red-600">
                            <span>Delete template?</span>
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => void deleteTemplate(tpl.id)}
                                className="font-semibold underline cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTplId(null)}
                                className="cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "export" && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="font-medium block">Output Format</label>
                  <select
                    value={outputFormat}
                    onChange={(e) =>
                      setOutputFormat(e.target.value as ImageOutputFormat)
                    }
                    className="h-8 w-full rounded border border-border bg-background px-2"
                  >
                    <option value="webp">WebP</option>
                    <option value="jpeg">JPEG</option>
                    <option value="png">PNG</option>
                  </select>
                </div>

                {outputFormat !== "png" && (
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>Quality</span>
                      <span className="font-mono">{quality}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="w-full accent-primary"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-medium">Background Fill</label>
                    {backgroundColor && (
                      <button
                        type="button"
                        onClick={() => {
                          setBackgroundColor(null);
                          pushHistory(transform, adjustments, bgRemoval, null);
                        }}
                        className="text-[11px] text-primary hover:underline cursor-pointer"
                      >
                        Transparent
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={backgroundColor || appSettings.jpegBackgroundColor}
                      onChange={(e) => {
                        setBackgroundColor(e.target.value);
                        pushHistory(transform, adjustments, bgRemoval, e.target.value);
                      }}
                      className="h-8 w-10 rounded border border-border p-0.5 cursor-pointer"
                    />
                    <span className="text-[11px] text-muted-foreground">
                      {backgroundColor || "None (transparent if supported)"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Main Canvas Viewport */}
        <main className="flex-1 flex flex-col min-w-0 bg-surface-muted/30 relative">
          <div
            ref={viewportRef}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 1.12 : 0.89;
              setZoom((z) => Math.min(8, Math.max(0.1, Number((z * delta).toFixed(2)))));
            }}
            onMouseDown={(e) => {
              if (e.button !== 0) return;
              setIsPanning(true);
              panStartRef.current = {
                x: e.clientX,
                y: e.clientY,
                panX: pan.x,
                panY: pan.y,
              };
            }}
            onMouseMove={(e) => {
              if (!isPanning || !panStartRef.current) return;
              setPan({
                x: panStartRef.current.panX + (e.clientX - panStartRef.current.x),
                y: panStartRef.current.panY + (e.clientY - panStartRef.current.y),
              });
            }}
            onMouseUp={() => setIsPanning(false)}
            onMouseLeave={() => setIsPanning(false)}
            className={`flex-1 flex items-center justify-center overflow-hidden relative select-none ${
              spacePressed || isPanning ? "cursor-grab active:cursor-grabbing" : "cursor-default"
            }`}
            style={bgStyle}
          >
            {loadingSource ? (
              <div className="flex flex-col items-center gap-2 rounded-lg bg-surface/90 px-4 py-3 shadow">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <span className="text-xs">Loading image...</span>
              </div>
            ) : loadError ? (
              <div className="max-w-md rounded-lg border border-red-500/30 bg-surface p-4 text-xs text-red-600 shadow">
                {loadError}
              </div>
            ) : (
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                className="relative shadow-2xl"
              >
                <canvas
                  ref={canvasRef}
                  style={{
                    maxWidth: "70vw",
                    maxHeight: "70vh",
                    imageRendering: zoom >= 2 ? "pixelated" : "auto",
                  }}
                  className="block"
                />
                {cropMode && (
                  <div
                    className="absolute border-2 border-primary bg-primary/10 pointer-events-none"
                    style={{
                      left: `${draftCrop.x * 100}%`,
                      top: `${draftCrop.y * 100}%`,
                      width: `${draftCrop.width * 100}%`,
                      height: `${draftCrop.height * 100}%`,
                    }}
                  />
                )}
              </div>
            )}

            {/* Zoom & Minimap indicator */}
            {zoom > 1.1 && sourceUrl && (
              <div className="absolute bottom-3 right-3 rounded border border-border bg-surface/90 p-1.5 shadow">
                <img
                  src={sourceUrl}
                  alt="Minimap"
                  className="h-14 w-14 object-contain opacity-80"
                />
                <div className="text-[10px] text-center font-mono mt-0.5">
                  {Math.round(zoom * 100)}%
                </div>
              </div>
            )}
          </div>

          {/* Bottom Info & Viewing Controls Bar */}
          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-1.5 text-[11px] text-muted-foreground">
            <div className="flex items-center gap-3 font-mono">
              <span>
                Source: {srcW}×{srcH}
              </span>
              <span>
                Output: {outDims.width}×{outDims.height} ({outputFormat.toUpperCase()})
              </span>
              {sourceSizeBytes > 0 && (
                <span>{(sourceSizeBytes / 1024).toFixed(1)} KB</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span>Background:</span>
              {(["checker", "white", "black", "blur"] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBgDisplay(b)}
                  className={`rounded px-1.5 py-0.5 capitalize cursor-pointer ${
                    bgDisplay === b
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-surface-muted"
                  }`}
                >
                  {b}
                </button>
              ))}

              <div className="h-3.5 w-px bg-border mx-1" />

              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.1, Number((z - 0.25).toFixed(2))))}
                className="p-1 hover:bg-surface-muted rounded cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="font-mono w-10 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(8, Number((z + 0.25).toFixed(2))))}
                className="p-1 hover:bg-surface-muted rounded cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1.5 py-0.5 hover:bg-surface-muted rounded cursor-pointer"
                title="Fit to screen"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1.5);
                  setPan({ x: 0, y: 0 });
                }}
                className="px-1.5 py-0.5 hover:bg-surface-muted rounded cursor-pointer flex items-center gap-1"
                title="100% actual view"
              >
                <Maximize2 className="h-3 w-3" />
                100%
              </button>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}
