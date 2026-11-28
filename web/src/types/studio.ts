export type ToolMode = 'organize' | 'images-to-pdf' | 'pdf-to-images' | 'split';

export type OrganizeViewMode = 'pages' | 'documents';

export type PageSizePreset = 'fit' | 'a4' | 'letter' | 'legal';

export type PageOrientation = 'auto' | 'portrait' | 'landscape';

export type MarginPreset = 'none' | 'small' | 'medium' | 'large';

export type ImageFitMode = 'contain' | 'cover' | 'stretch';

export type ImageExportFormat = 'png' | 'jpeg' | 'webp' | 'bmp';

export type DpiPreset = 72 | 150 | 300;

export type PageNumberPosition = 'none' | 'bottom-center' | 'bottom-right' | 'top-right';

export type PageNumberFormat = 'n' | 'page-n' | 'n-of-total';

export type SplitMode = 'extract-selected' | 'custom-ranges' | 'every-n' | 'burst';

export type RotationAngle = 0 | 90 | 180 | 270;

export type SupportedImageFormat =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'svg'
  | 'avif'
  | 'tiff'
  | 'ico';

export interface StudioDocument {
  id: string;
  name: string;
  kind: 'pdf' | 'image';
  formatLabel: string;
  mimeType: string;
  sizeBytes: number;
  rawBytes: Uint8Array;
  pageCount: number;
  addedAt: number;
}

export interface StudioPageItem {
  id: string;
  docId: string;
  docName: string;
  kind: 'pdf-page' | 'image' | 'blank';
  formatLabel: string;
  /** 0-based page index inside the source PDF or multi-frame TIFF */
  sourcePageIndex: number;
  /** Intrinsic pixel or PDF-point width (unrotated) */
  width: number;
  /** Intrinsic pixel or PDF-point height (unrotated) */
  height: number;
  /** User-applied extra clockwise rotation */
  rotation: RotationAngle;
  /** Data URL or Object URL for fast grid display */
  thumbnailUrl: string;
  /** Optional higher-res Data URL for lightbox preview if image */
  previewUrl?: string;
  /** Decoded RGBA or normalized PNG/JPEG bytes for non-native formats like TIFF/ICO */
  normalizedImageBytes?: Uint8Array;
  normalizedImageMime?: 'image/png' | 'image/jpeg';
  rgba?: Uint8Array;
  hasAlpha?: boolean;
  exifOrientation?: number;
  selected: boolean;
}

export interface PdfExportSettings {
  pageSize: PageSizePreset;
  orientation: PageOrientation;
  margin: MarginPreset;
  imageFit: ImageFitMode;
  backgroundColor: string;
  jpegQuality: number;
  compressImages: boolean;
  pageNumberPosition: PageNumberPosition;
  pageNumberFormat: PageNumberFormat;
  watermarkText: string;
  watermarkOpacity: number;
  outputFilename: string;
  title: string;
  author: string;
}

export interface PdfToImagesSettings {
  format: ImageExportFormat;
  dpi: DpiPreset;
  quality: number;
  rangeInput: string;
  zipFilename: string;
}

export interface SplitSettings {
  mode: SplitMode;
  rangeInput: string;
  everyN: number;
  outputPrefix: string;
}

export interface RenderedImageOutput {
  id: string;
  filename: string;
  format: ImageExportFormat;
  mimeType: string;
  width: number;
  height: number;
  dpi: DpiPreset;
  sizeBytes: number;
  bytes: Uint8Array;
  previewUrl: string;
  pageNumber: number;
  sourceDocName: string;
}

export interface SplitOutputFile {
  filename: string;
  pageCount: number;
  label: string;
  bytes: Uint8Array;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
}
