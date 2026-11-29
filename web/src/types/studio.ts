export type StudioMode = 'organize' | 'img2pdf' | 'pdf2img' | 'split';

export type RotationAngle = 0 | 90 | 180 | 270;

export type SupportedFormat =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'tiff'
  | 'svg'
  | 'avif'
  | 'ico'
  | 'heic'
  | 'pdf';

export type PageSizePreset = 'a4' | 'letter' | 'legal' | 'fit';
export type OrientationPreset = 'auto' | 'portrait' | 'landscape';
export type MarginPreset = 'none' | 'small' | 'medium' | 'large' | 'custom';
export type ImageCompressionPreset = 'lossless' | 'balanced' | 'compact';

export type PageNumberTemplate =
  | 'Page {n} of {total}'
  | '{n} / {total}'
  | 'Page {n}'
  | '{n}';

export type PageNumberPosition =
  | 'bottom-center'
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-center';

export type WatermarkStyle = 'diagonal' | 'center';

export type ImageOutputFormat = 'png' | 'jpeg' | 'webp';
export type ExportDpi = 72 | 150 | 300;

export type SplitStrategy = 'custom-ranges' | 'extract-selected' | 'every-n' | 'burst';

export interface SourceDocument {
  id: string;
  name: string;
  format: SupportedFormat;
  sizeBytes: number;
  pageCount: number;
  /** Raw original file bytes kept once per source document and shared by reference across snapshots. */
  bytes: Uint8Array;
}

export interface WorkspacePage {
  id: string;
  docId: string;
  sourceName: string;
  sourceFormat: SupportedFormat;
  /** 0-based page or frame index inside the source document (e.g. PDF page or multi-page TIFF frame). */
  sourcePageIndex: number;
  width: number;
  height: number;
  rotation: RotationAngle;
  /** Bounded-resolution preview URL (`blob:` or `data:`) shared across undo/redo snapshots. */
  thumbnailUrl: string;
  /** Optional pre-normalized lossless PNG bytes for multi-frame TIFF / ICO / fallback BMP frames. */
  normalizedPngBytes?: Uint8Array;
  /** Optional EXIF orientation already accounted for in dimensions/thumbnail. */
  exifOrientation?: number;
}

export interface PdfExportOptions {
  outputName: string;
  pageSize: PageSizePreset;
  orientation: OrientationPreset;
  marginPreset: MarginPreset;
  customMarginMm: number;
  backgroundColor: string;
  compression: ImageCompressionPreset;
  jpegQuality: number;
  pageRangeFilter: string;
  pageNumbersEnabled: boolean;
  pageNumberTemplate: PageNumberTemplate;
  pageNumberPosition: PageNumberPosition;
  pageNumberFontSize: number;
  watermarkText: string;
  watermarkStyle: WatermarkStyle;
  watermarkOpacity: number;
  watermarkFontSize: number;
  watermarkColor: string;
  metadataTitle: string;
  metadataAuthor: string;
}

export interface ImageExportOptions {
  outputName: string;
  format: ImageOutputFormat;
  dpi: ExportDpi;
  jpegQuality: number;
  backgroundColor: string;
  pageRangeFilter: string;
}

export interface SplitExportOptions {
  outputName: string;
  strategy: SplitStrategy;
  rangeExpression: string;
  mergeRangesIntoSinglePdf: boolean;
  everyNPages: number;
}

export interface IndividualExportItem {
  filename: string;
  mimeType: string;
  blob: Blob;
  pageNumber: number;
}

export interface ExportArtifact {
  filename: string;
  mimeType: string;
  blob: Blob;
  sizeBytes: number;
  itemCount: number;
  summary: string;
  createdAtMs: number;
  individualItems?: IndividualExportItem[];
}

export interface ImportIssue {
  id: string;
  filename: string;
  code: 'heic-unsupported' | 'encrypted-pdf' | 'corrupt-file' | 'unsupported-format';
  title: string;
  message: string;
  cliHint?: string;
}

export interface ActionToast {
  id: string;
  message: string;
  kind: 'info' | 'success' | 'warning';
  canUndo?: boolean;
}
