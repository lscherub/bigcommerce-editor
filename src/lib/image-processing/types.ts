export type ImageOutputFormat = "webp" | "jpeg" | "png";

export interface ImageProcessingSettings {
  defaultFormat: ImageOutputFormat;
  quality: number;
  preserveTransparency: boolean;
  jpegBackgroundColor: string;
  preserveOriginalDimensions: boolean;
  maxWidth: number;
  maxHeight: number;
  preserveOriginalFiles: boolean;
}

export const DEFAULT_IMAGE_PROCESSING_SETTINGS: ImageProcessingSettings = {
  defaultFormat: "webp",
  quality: 85,
  preserveTransparency: true,
  jpegBackgroundColor: "#ffffff",
  preserveOriginalDimensions: true,
  maxWidth: 2048,
  maxHeight: 2048,
  preserveOriginalFiles: true,
};

export interface ImageValidationResult {
  valid: boolean;
  width: number;
  height: number;
  mime: string;
  isAnimated: boolean;
  error?: string;
}

export interface ConvertedImageResult {
  file: File;
  originalFilename: string;
  outputFormat: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  wasConverted: boolean;
  isAnimated: boolean;
  warning?: string;
}

export interface ImageAdjustments {
  brightness: number; // -100 to 100, default 0
  contrast: number; // -100 to 100, default 0
  saturation: number; // -100 to 100, default 0
  temperature: number; // -100 to 100, default 0
  tint: number; // -100 to 100, default 0
  vibrance: number; // -100 to 100, default 0
  hue: number; // -180 to 180, default 0
  sharpen: number; // 0 to 100, default 0
  blur: number; // 0 to 20, default 0
  grayscale: boolean;
  sepia: boolean;
  invert: boolean;
  vignette: number; // 0 to 100, default 0
}

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  hue: 0,
  sharpen: 0,
  blur: 0,
  grayscale: false,
  sepia: false,
  invert: false,
  vignette: 0,
};

export interface ImageTransformState {
  rotateDeg: number; // 0, 90, 180, 270
  straightenDeg: number; // -45 to 45
  flipH: boolean;
  flipV: boolean;
  crop: {
    x: number; // normalized 0..1
    y: number; // normalized 0..1
    width: number; // normalized 0..1
    height: number; // normalized 0..1
  } | null;
  resizeWidth: number | null;
  resizeHeight: number | null;
}

export const DEFAULT_IMAGE_TRANSFORM: ImageTransformState = {
  rotateDeg: 0,
  straightenDeg: 0,
  flipH: false,
  flipV: false,
  crop: null,
  resizeWidth: null,
  resizeHeight: null,
};

export interface ImageStudioTemplate {
  id: string;
  name: string;
  description?: string;
  aspectRatio?: string | null; // e.g. "1:1", "4:3", "16:9", "free", or "W:H"
  maxWidth?: number | null;
  maxHeight?: number | null;
  backgroundColor?: string | null;
  outputFormat?: ImageOutputFormat;
  quality?: number;
  adjustments: Partial<ImageAdjustments>;
  createdAt: string;
  updatedAt: string;
}

export interface ImagePreset {
  id: string;
  name: string;
  builtIn?: boolean;
  adjustments: Partial<ImageAdjustments>;
}
