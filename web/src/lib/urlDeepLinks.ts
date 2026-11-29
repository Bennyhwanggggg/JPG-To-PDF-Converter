import type { PdfCompressionLevel } from './pdfCompressUnlockRedact';
import type {
  CropUnit,
  PageNumberFormatStyle,
  PageNumberPosition,
  RotateTargetFilter,
  WatermarkPlacement,
} from './pdfCropRotateStamp';
import type { ScanFilterMode } from './pdfScanHtmlCompare';
import type { ExportDpi, ImageOutputFormat, PageSizePreset } from '../types/studio';

export interface ParsedDeepLinkParams {
  sample: boolean;
  agentMode: boolean;
  level?: PdfCompressionLevel;
  dpi?: ExportDpi;
  customDpi?: number;
  imageFormat?: ImageOutputFormat;
  pageNumberFormat?: PageNumberFormatStyle;
  angle?: 90 | 180 | 270 | -90;
  rotationTarget?: RotateTargetFilter;
  pageNumberPosition?: PageNumberPosition;
  watermarkPlacement?: WatermarkPlacement;
  watermarkText?: string;
  searchQuery?: string;
  hubFilterQuery?: string;
  ranges?: string;
  pageSize?: PageSizePreset;
  scanFilter?: ScanFilterMode;
  cropMargin?: number;
  cropUnit?: CropUnit;
  outputName?: string;
}

const VALID_IMAGE_FORMATS: Record<string, ImageOutputFormat> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
};

const VALID_PAGE_NUMBER_FORMATS = new Set<PageNumberFormatStyle>([
  'numeric',
  'page-x',
  'x-of-n',
  'page-x-of-n',
  'roman-lower',
  'roman-upper',
]);

const VALID_PAGE_NUMBER_POSITIONS = new Set<PageNumberPosition>([
  'bottom-center',
  'bottom-right',
  'bottom-left',
  'top-center',
  'top-right',
  'top-left',
]);

const VALID_WATERMARK_PLACEMENTS = new Set<WatermarkPlacement>([
  'diagonal',
  'center',
  'tile',
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
]);

export function parseUrlDeepLinkParams(search: string): ParsedDeepLinkParams {
  const raw = search.startsWith('?') ? search.slice(1) : search;
  const params = new URLSearchParams(raw);

  const sampleRaw = (params.get('sample') ?? '').trim().toLowerCase();
  const sample = sampleRaw === '1' || sampleRaw === 'true' || sampleRaw === 'yes';
  const agentMode = (params.get('mode') ?? '').trim().toLowerCase() === 'agent';

  const result: ParsedDeepLinkParams = { sample, agentMode };

  const levelRaw = (params.get('level') ?? params.get('preset') ?? '').trim().toLowerCase();
  if (levelRaw === 'extreme' || levelRaw === 'recommended' || levelRaw === 'lossless') {
    result.level = levelRaw;
  }

  const dpiRaw = Number(params.get('dpi'));
  if (Number.isFinite(dpiRaw) && dpiRaw >= 36 && dpiRaw <= 600) {
    result.customDpi = Math.round(dpiRaw);
    if (dpiRaw <= 96) result.dpi = 72;
    else if (dpiRaw >= 240) result.dpi = 300;
    else result.dpi = 150;
  }

  const fmtRaw = (params.get('format') ?? '').trim().toLowerCase();
  if (fmtRaw && VALID_IMAGE_FORMATS[fmtRaw]) {
    result.imageFormat = VALID_IMAGE_FORMATS[fmtRaw];
  }
  if (fmtRaw && VALID_PAGE_NUMBER_FORMATS.has(fmtRaw as PageNumberFormatStyle)) {
    result.pageNumberFormat = fmtRaw as PageNumberFormatStyle;
  }

  const angleNum = Number(params.get('angle'));
  if (angleNum === 90 || angleNum === 180 || angleNum === 270 || angleNum === -90) {
    result.angle = angleNum;
  }

  const targetRaw = (params.get('target') ?? params.get('scope') ?? '').trim().toLowerCase();
  if (['all', 'even', 'odd', 'portrait', 'landscape'].includes(targetRaw)) {
    result.rotationTarget = targetRaw as RotateTargetFilter;
  }

  const posRaw = (params.get('position') ?? params.get('placement') ?? '').trim().toLowerCase();
  if (VALID_PAGE_NUMBER_POSITIONS.has(posRaw as PageNumberPosition)) {
    result.pageNumberPosition = posRaw as PageNumberPosition;
  }
  if (VALID_WATERMARK_PLACEMENTS.has(posRaw as WatermarkPlacement)) {
    result.watermarkPlacement = posRaw as WatermarkPlacement;
  }

  const wm = params.get('watermark') ?? params.get('text');
  if (wm && wm.trim()) {
    result.watermarkText = wm.trim();
  }

  const searchParam = params.get('search') ?? params.get('query');
  const qParam = params.get('q');
  if (searchParam && searchParam.trim()) {
    result.searchQuery = searchParam.trim();
  } else if (qParam && qParam.trim()) {
    result.searchQuery = qParam.trim();
    result.hubFilterQuery = qParam.trim();
  }

  const ranges = params.get('ranges') ?? params.get('pages');
  if (ranges && ranges.trim()) {
    result.ranges = ranges.trim();
  }

  const pageSizeRaw = (params.get('pageSize') ?? '').trim().toLowerCase();
  if (['a4', 'letter', 'legal', 'fit'].includes(pageSizeRaw)) {
    result.pageSize = pageSizeRaw as PageSizePreset;
  }

  const filterRaw = (params.get('filter') ?? '').trim().toLowerCase();
  if (['bw-document', 'magic-color', 'grayscale', 'original'].includes(filterRaw)) {
    result.scanFilter = filterRaw as ScanFilterMode;
  }

  const cropMargin = Number(params.get('margin'));
  if (Number.isFinite(cropMargin) && cropMargin >= 0) {
    result.cropMargin = cropMargin;
  }

  const unitRaw = (params.get('unit') ?? '').trim().toLowerCase();
  if (unitRaw === 'pt' || unitRaw === 'mm' || unitRaw === 'fraction') {
    result.cropUnit = unitRaw;
  }

  const output = params.get('output') ?? params.get('outputName');
  if (output && output.trim()) {
    result.outputName = output.trim();
  }

  return result;
}
