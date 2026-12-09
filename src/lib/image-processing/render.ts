import { getOutputMime, replaceFileExtension } from "./convert";
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  DEFAULT_IMAGE_TRANSFORM,
  ImageAdjustments,
  ImageOutputFormat,
  ImagePreset,
  ImageTransformState,
} from "./types";

export const BUILT_IN_PRESETS: ImagePreset[] = [
  {
    id: "builtin_original",
    name: "Original",
    builtIn: true,
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
  },
  {
    id: "builtin_product_clean",
    name: "Product Clean",
    builtIn: true,
    adjustments: {
      brightness: 6,
      contrast: 10,
      saturation: 8,
      sharpen: 15,
    },
  },
  {
    id: "builtin_bright_crisp",
    name: "Bright & Crisp",
    builtIn: true,
    adjustments: {
      brightness: 12,
      contrast: 14,
      vibrance: 15,
      sharpen: 25,
    },
  },
  {
    id: "builtin_warm_studio",
    name: "Warm Studio",
    builtIn: true,
    adjustments: {
      brightness: 4,
      contrast: 8,
      temperature: 16,
      saturation: 10,
    },
  },
  {
    id: "builtin_cool_clean",
    name: "Cool Clean",
    builtIn: true,
    adjustments: {
      brightness: 5,
      contrast: 10,
      temperature: -14,
      saturation: 6,
    },
  },
  {
    id: "builtin_bw_classic",
    name: "B&W Classic",
    builtIn: true,
    adjustments: {
      grayscale: true,
      contrast: 18,
      brightness: 4,
    },
  },
];

export interface RenderOptions {
  transform: ImageTransformState;
  adjustments: ImageAdjustments;
  backgroundColor?: string | null;
  removeBackground?: {
    enabled: boolean;
    tolerance: number; // 5..80
  };
  /** Optional max preview dimension to keep live slider scrubbing fast */
  maxPreviewDimension?: number;
}

export function computeOrientedDimensions(
  srcW: number,
  srcH: number,
  rotateDeg: number
): { width: number; height: number } {
  const norm = ((rotateDeg % 360) + 360) % 360;
  if (norm === 90 || norm === 270) {
    return { width: srcH, height: srcW };
  }
  return { width: srcW, height: srcH };
}

export function computeOutputDimensions(
  srcW: number,
  srcH: number,
  transform: ImageTransformState
): { width: number; height: number } {
  const oriented = computeOrientedDimensions(srcW, srcH, transform.rotateDeg);
  const cropW = transform.crop
    ? Math.max(1, Math.round(oriented.width * transform.crop.width))
    : oriented.width;
  const cropH = transform.crop
    ? Math.max(1, Math.round(oriented.height * transform.crop.height))
    : oriented.height;

  if (transform.resizeWidth && transform.resizeHeight) {
    return {
      width: Math.max(1, Math.round(transform.resizeWidth)),
      height: Math.max(1, Math.round(transform.resizeHeight)),
    };
  }
  return { width: cropW, height: cropH };
}

function buildCssFilterString(adj: ImageAdjustments): string {
  const parts: string[] = [];
  if (adj.brightness !== 0) {
    parts.push(`brightness(${Math.max(0.1, 1 + adj.brightness / 100).toFixed(3)})`);
  }
  if (adj.contrast !== 0) {
    parts.push(`contrast(${Math.max(0.1, 1 + adj.contrast / 100).toFixed(3)})`);
  }
  const satFactor = 1 + (adj.saturation + adj.vibrance * 0.5) / 100;
  if (adj.saturation !== 0 || adj.vibrance !== 0) {
    parts.push(`saturate(${Math.max(0, satFactor).toFixed(3)})`);
  }
  if (adj.hue !== 0) {
    parts.push(`hue-rotate(${adj.hue}deg)`);
  }
  if (adj.blur > 0) {
    parts.push(`blur(${adj.blur}px)`);
  }
  if (adj.grayscale) {
    parts.push("grayscale(1)");
  }
  if (adj.sepia) {
    parts.push("sepia(1)");
  }
  if (adj.invert) {
    parts.push("invert(1)");
  }
  return parts.length > 0 ? parts.join(" ") : "none";
}

function applyCornerFloodFillBgRemoval(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tolerance: number
) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Sample 4 corners to estimate uniform background color
  const corners = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const idx of corners) {
    if (data[idx + 3] > 200) {
      rSum += data[idx];
      gSum += data[idx + 1];
      bSum += data[idx + 2];
      count++;
    }
  }
  if (count === 0) return;

  const bgR = rSum / count;
  const bgG = gSum / count;
  const bgB = bSum / count;
  const maxDist = tolerance * 2.5;
  const softDist = maxDist * 1.25;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const seed = (x: number, y: number) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    const dr = data[idx] - bgR;
    const dg = data[idx + 1] - bgG;
    const db = data[idx + 2] - bgB;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);

    if (dist <= maxDist) {
      data[idx + 3] = 0;
      const x = pos % w;
      const y = (pos - x) / w;
      if (x > 0 && !visited[pos - 1]) {
        visited[pos - 1] = 1;
        queue[tail++] = pos - 1;
      }
      if (x < w - 1 && !visited[pos + 1]) {
        visited[pos + 1] = 1;
        queue[tail++] = pos + 1;
      }
      if (y > 0 && !visited[pos - w]) {
        visited[pos - w] = 1;
        queue[tail++] = pos - w;
      }
      if (y < h - 1 && !visited[pos + w]) {
        visited[pos + w] = 1;
        queue[tail++] = pos + w;
      }
    } else if (dist <= softDist) {
      const alphaFactor = (dist - maxDist) / (softDist - maxDist);
      data[idx + 3] = Math.round(data[idx + 3] * alphaFactor);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

function applySharpen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  amount: number
) {
  const strength = Math.min(1, amount / 100) * 0.8;
  const src = ctx.getImageData(0, 0, w, h);
  const dst = ctx.createImageData(w, h);
  const s = src.data;
  const d = dst.data;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        d[idx] = s[idx];
        d[idx + 1] = s[idx + 1];
        d[idx + 2] = s[idx + 2];
        d[idx + 3] = s[idx + 3];
        continue;
      }
      const up = ((y - 1) * w + x) * 4;
      const down = ((y + 1) * w + x) * 4;
      const left = (y * w + (x - 1)) * 4;
      const right = (y * w + (x + 1)) * 4;

      for (let c = 0; c < 3; c++) {
        const lap =
          5 * s[idx + c] - s[up + c] - s[down + c] - s[left + c] - s[right + c];
        const blended = s[idx + c] * (1 - strength) + lap * strength;
        d[idx + c] = Math.max(0, Math.min(255, Math.round(blended)));
      }
      d[idx + 3] = s[idx + 3];
    }
  }
  ctx.putImageData(dst, 0, 0);
}

export function renderImageToCanvas(
  source: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  options: RenderOptions
): { width: number; height: number } {
  const srcW = source.naturalWidth || source.width;
  const srcH = source.naturalHeight || source.height;
  if (!srcW || !srcH) return { width: 0, height: 0 };

  const { transform, adjustments, backgroundColor, removeBackground, maxPreviewDimension } =
    options;

  const oriented = computeOrientedDimensions(srcW, srcH, transform.rotateDeg);
  const outDims = computeOutputDimensions(srcW, srcH, transform);

  let finalW = outDims.width;
  let finalH = outDims.height;

  if (maxPreviewDimension && (finalW > maxPreviewDimension || finalH > maxPreviewDimension)) {
    const scale = Math.min(maxPreviewDimension / finalW, maxPreviewDimension / finalH);
    finalW = Math.max(1, Math.round(finalW * scale));
    finalH = Math.max(1, Math.round(finalH * scale));
  }

  // Step 1: Render oriented + straightened + flipped full-oriented image onto intermediate canvas
  const stepScale = Math.min(
    1,
    maxPreviewDimension ? maxPreviewDimension / Math.max(oriented.width, oriented.height) : 1
  );
  const workW = Math.max(1, Math.round(oriented.width * stepScale));
  const workH = Math.max(1, Math.round(oriented.height * stepScale));

  const workCanvas = document.createElement("canvas");
  workCanvas.width = workW;
  workCanvas.height = workH;
  const wCtx = workCanvas.getContext("2d");
  if (!wCtx) return { width: finalW, height: finalH };

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = "high";
  wCtx.save();
  wCtx.translate(workW / 2, workH / 2);
  wCtx.rotate(((transform.rotateDeg + transform.straightenDeg) * Math.PI) / 180);
  wCtx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);

  if (transform.straightenDeg !== 0) {
    // Slight zoom to cover corners when straightening
    const rad = Math.abs((transform.straightenDeg * Math.PI) / 180);
    const zoom = Math.cos(rad) + Math.sin(rad) * Math.max(srcW / srcH, srcH / srcW);
    wCtx.scale(zoom, zoom);
  }

  const drawW = Math.round(srcW * stepScale);
  const drawH = Math.round(srcH * stepScale);
  wCtx.filter = buildCssFilterString(adjustments);
  wCtx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  wCtx.filter = "none";
  wCtx.restore();

  // Step 2: Crop & resize to final targetCanvas
  targetCanvas.width = finalW;
  targetCanvas.height = finalH;
  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return { width: finalW, height: finalH };

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, finalW, finalH);

  const sx = transform.crop ? Math.round(transform.crop.x * workW) : 0;
  const sy = transform.crop ? Math.round(transform.crop.y * workH) : 0;
  const sw = transform.crop ? Math.max(1, Math.round(transform.crop.width * workW)) : workW;
  const sh = transform.crop ? Math.max(1, Math.round(transform.crop.height * workH)) : workH;

  ctx.drawImage(workCanvas, sx, sy, sw, sh, 0, 0, finalW, finalH);

  // Step 3: Local background removal (before filling backgroundColor!)
  if (removeBackground?.enabled) {
    applyCornerFloodFillBgRemoval(ctx, finalW, finalH, removeBackground.tolerance);
  }

  // Step 4: Temperature & Tint overlay
  if (adjustments.temperature !== 0 || adjustments.tint !== 0) {
    const imgData = ctx.getImageData(0, 0, finalW, finalH);
    const d = imgData.data;
    const tempShift = adjustments.temperature * 0.6;
    const tintShift = adjustments.tint * 0.5;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      d[i] = Math.max(0, Math.min(255, d[i] + tempShift));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] - tintShift));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] - tempShift));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // Step 5: Sharpen
  if (adjustments.sharpen > 0) {
    applySharpen(ctx, finalW, finalH, adjustments.sharpen);
  }

  // Step 6: Vignette
  if (adjustments.vignette > 0) {
    const strength = (adjustments.vignette / 100) * 0.75;
    const cx = finalW / 2;
    const cy = finalH / 2;
    const radius = Math.sqrt(cx * cx + cy * cy);
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, finalW, finalH);
  }

  // Step 7: Optional solid background fill behind transparent pixels
  if (backgroundColor) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, finalW, finalH);
    ctx.restore();
  }

  return { width: finalW, height: finalH };
}

export async function exportStudioImage(
  source: HTMLImageElement,
  filename: string,
  options: RenderOptions & {
    outputFormat: ImageOutputFormat;
    quality: number;
    jpegBackgroundColor: string;
  }
): Promise<File> {
  const canvas = document.createElement("canvas");
  const bg =
    options.outputFormat === "jpeg"
      ? options.backgroundColor || options.jpegBackgroundColor || "#ffffff"
      : options.backgroundColor || null;

  renderImageToCanvas(source, canvas, {
    ...options,
    backgroundColor: bg,
    maxPreviewDimension: undefined,
  });

  const mime = getOutputMime(options.outputFormat);
  const quality =
    options.outputFormat === "png"
      ? undefined
      : Math.min(1, Math.max(0.01, options.quality / 100));

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), mime, quality)
  );
  if (!blob) {
    throw new Error(`Failed to encode image as ${options.outputFormat.toUpperCase()}.`);
  }

  return new File([blob], replaceFileExtension(filename, options.outputFormat), {
    type: mime,
    lastModified: Date.now(),
  });
}

export function createInitialStudioState() {
  return {
    transform: { ...DEFAULT_IMAGE_TRANSFORM },
    adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
  };
}
