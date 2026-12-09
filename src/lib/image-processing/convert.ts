import {
  ConvertedImageResult,
  DEFAULT_IMAGE_PROCESSING_SETTINGS,
  ImageOutputFormat,
  ImageProcessingSettings,
} from "./types";

const SUPPORTED_INPUT_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export function isSupportedImageFile(file: File): boolean {
  if (file.type && SUPPORTED_INPUT_MIMES.has(file.type.toLowerCase())) {
    return true;
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return ["jpg", "jpeg", "png", "webp", "gif", "avif"].includes(ext);
}

/**
 * Inspects GIF and WebP binary headers to detect animated images
 * so we never silently flatten them into a single static frame.
 */
export async function detectAnimatedImage(
  file: File
): Promise<{ isAnimated: boolean; format: string | null }> {
  const mime = file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";

  if (mime === "image/gif" || ext === "gif") {
    const slice = await file.slice(0, Math.min(file.size, 512 * 1024)).arrayBuffer();
    const bytes = new Uint8Array(slice);
    if (
      bytes.length >= 6 &&
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46
    ) {
      // Count Graphic Control Extension blocks (0x21 0xF9 0x04)
      let gceCount = 0;
      for (let i = 6; i < bytes.length - 3; i++) {
        if (bytes[i] === 0x21 && bytes[i + 1] === 0xf9 && bytes[i + 2] === 0x04) {
          gceCount++;
          if (gceCount > 1) return { isAnimated: true, format: "gif" };
        }
      }
    }
    return { isAnimated: false, format: "gif" };
  }

  if (mime === "image/webp" || ext === "webp") {
    const slice = await file.slice(0, Math.min(file.size, 64)).arrayBuffer();
    const bytes = new Uint8Array(slice);
    // RIFF....WEBP
    if (
      bytes.length >= 21 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      const chunk = String.fromCharCode(
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15]
      );
      if (chunk === "VP8X" && (bytes[20] & 0x02) !== 0) {
        return { isAnimated: true, format: "webp" };
      }
    }
    return { isAnimated: false, format: "webp" };
  }

  return { isAnimated: false, format: null };
}

export function getOutputMime(format: ImageOutputFormat): string {
  switch (format) {
    case "jpeg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "webp":
    default:
      return "image/webp";
  }
}

export function replaceFileExtension(
  filename: string,
  format: ImageOutputFormat
): string {
  const ext = format === "jpeg" ? "jpg" : format;
  const base = filename.replace(/\.[^.]+$/, "");
  return `${base || "image"}.${ext}`;
}

export async function loadImageProcessingSettings(): Promise<ImageProcessingSettings> {
  try {
    const res = await fetch("/api/preferences", { cache: "no-store" });
    if (!res.ok) return DEFAULT_IMAGE_PROCESSING_SETTINGS;
    const json = await res.json();
    const ip = json?.preferences?.imageProcessing;
    if (!ip || typeof ip !== "object") {
      return DEFAULT_IMAGE_PROCESSING_SETTINGS;
    }
    return {
      ...DEFAULT_IMAGE_PROCESSING_SETTINGS,
      ...ip,
    };
  } catch {
    return DEFAULT_IMAGE_PROCESSING_SETTINGS;
  }
}

async function decodeImageDimensionsAndBitmap(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode image "${file.name}"`));
      el.src = url;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export async function convertImageFile(
  file: File,
  settings: ImageProcessingSettings = DEFAULT_IMAGE_PROCESSING_SETTINGS,
  options?: { flattenAnimated?: boolean }
): Promise<ConvertedImageResult> {
  if (!isSupportedImageFile(file)) {
    throw new Error(
      `Unsupported image format "${file.type || file.name}". Supported: JPEG, PNG, WebP, GIF, AVIF.`
    );
  }

  const animCheck = await detectAnimatedImage(file);
  if (animCheck.isAnimated && !options?.flattenAnimated) {
    // Preserve animation by keeping the original animated file and warning the user
    return {
      file,
      originalFilename: file.name,
      outputFormat: animCheck.format ?? "gif",
      width: 0,
      height: 0,
      originalWidth: 0,
      originalHeight: 0,
      wasConverted: false,
      isAnimated: true,
      warning: `"${file.name}" is an animated ${animCheck.format?.toUpperCase()}. Animation was preserved without converting to a static ${settings.defaultFormat.toUpperCase()} frame.`,
    };
  }

  const decoded = await decodeImageDimensionsAndBitmap(file);
  try {
    const origW = decoded.width;
    const origH = decoded.height;
    if (origW <= 0 || origH <= 0) {
      throw new Error(`Image "${file.name}" has invalid dimensions (${origW}x${origH}).`);
    }

    let targetW = origW;
    let targetH = origH;

    if (!settings.preserveOriginalDimensions) {
      const maxW = Math.max(64, settings.maxWidth || 2048);
      const maxH = Math.max(64, settings.maxHeight || 2048);
      if (origW > maxW || origH > maxH) {
        const scale = Math.min(maxW / origW, maxH / origH);
        targetW = Math.max(1, Math.round(origW * scale));
        targetH = Math.max(1, Math.round(origH * scale));
      }
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not initialize 2D canvas context for image conversion.");
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    const outFormat = settings.defaultFormat;
    const outMime = getOutputMime(outFormat);

    // JPEG does not support alpha; or if user disabled preserveTransparency, fill background
    if (outFormat === "jpeg" || !settings.preserveTransparency) {
      ctx.fillStyle = settings.jpegBackgroundColor || "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
    }

    decoded.draw(ctx, targetW, targetH);

    const quality =
      outFormat === "png"
        ? undefined
        : Math.min(1, Math.max(0.01, (settings.quality ?? 85) / 100));

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outMime, quality)
    );

    if (!blob) {
      throw new Error(
        `Browser failed to encode "${file.name}" as ${outFormat.toUpperCase()}.`
      );
    }

    const newFilename = replaceFileExtension(file.name, outFormat);
    const convertedFile = new File([blob], newFilename, {
      type: outMime,
      lastModified: Date.now(),
    });

    return {
      file: convertedFile,
      originalFilename: file.name,
      outputFormat: outFormat,
      width: targetW,
      height: targetH,
      originalWidth: origW,
      originalHeight: origH,
      wasConverted: true,
      isAnimated: false,
    };
  } finally {
    decoded.cleanup();
  }
}

export async function fetchImageFromUrl(url: string): Promise<File> {
  const res = await fetch("/api/images/fetch-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  if (!res.ok) {
    let msg = `Failed to fetch image from URL (HTTP ${res.status})`;
    try {
      const json = await res.json();
      if (json?.error) msg = json.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(msg);
  }

  const contentType = res.headers.get("content-type") || "image/png";
  const rawName = res.headers.get("x-original-filename") || "imported-image";
  const filename = decodeURIComponent(rawName);
  const blob = await res.blob();
  return new File([blob], filename, { type: contentType, lastModified: Date.now() });
}

function extractUrlsFromHtml(html: string): string[] {
  const urls: string[] = [];
  const imgSrcRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = imgSrcRegex.exec(html)) !== null) {
    if (match[1]) urls.push(match[1]);
  }
  return urls;
}

function isHttpUrl(val: string): boolean {
  try {
    const u = new URL(val.trim());
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export async function extractDroppedImages(
  dataTransfer: DataTransfer
): Promise<{ files: File[]; errors: string[] }> {
  const files: File[] = [];
  const errors: string[] = [];

  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (const f of Array.from(dataTransfer.files)) {
      if (isSupportedImageFile(f)) {
        files.push(f);
      } else {
        errors.push(`Unsupported file "${f.name}"`);
      }
    }
  }

  // If no files came through directly, check dragged browser URLs / HTML img tags
  if (files.length === 0) {
    const candidateUrls = new Set<string>();

    const uriList = dataTransfer.getData("text/uri-list");
    if (uriList) {
      for (const line of uriList.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#") && isHttpUrl(trimmed)) {
          candidateUrls.add(trimmed);
        }
      }
    }

    if (candidateUrls.size === 0) {
      const html = dataTransfer.getData("text/html");
      if (html) {
        for (const u of extractUrlsFromHtml(html)) {
          if (isHttpUrl(u)) candidateUrls.add(u);
        }
      }
    }

    if (candidateUrls.size === 0) {
      const plain = dataTransfer.getData("text/plain");
      if (plain && isHttpUrl(plain)) {
        candidateUrls.add(plain.trim());
      }
    }

    for (const url of candidateUrls) {
      try {
        const fetched = await fetchImageFromUrl(url);
        files.push(fetched);
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : `Could not retrieve image from ${url}. Try downloading and uploading it manually.`
        );
      }
    }
  }

  return { files, errors };
}

export async function extractPastedImages(
  clipboardData: DataTransfer | null
): Promise<{ files: File[]; errors: string[] }> {
  if (!clipboardData) return { files: [], errors: [] };
  const files: File[] = [];
  const errors: string[] = [];

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (const f of Array.from(clipboardData.files)) {
      if (isSupportedImageFile(f)) {
        files.push(f);
      }
    }
  }

  if (files.length === 0) {
    const text = clipboardData.getData("text/plain")?.trim() ?? "";
    if (text && isHttpUrl(text)) {
      try {
        const fetched = await fetchImageFromUrl(text);
        files.push(fetched);
      } catch (err) {
        errors.push(
          err instanceof Error
            ? err.message
            : "Could not retrieve pasted image URL."
        );
      }
    }
  }

  return { files, errors };
}
