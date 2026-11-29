import { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  Download,
  FileText,
  FolderOpen,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { cropPdfBytes } from '../lib/pdfCropRotateStamp';
import { redactPdfBytes } from '../lib/pdfCompressUnlockRedact';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  renderTypedSignaturePng,
  type PdfAnnotation,
  type PdfSignaturePlacement,
} from '../lib/pdfEditAndSign';
import { readBlobBytes } from '../lib/pdfEngine';
import { sanitizeOutputStem } from '../lib/pageRanges';
import { encodeRgbaToPng } from '../lib/pngCodec';
import { generateSampleFiles } from '../lib/sampleFiles';
import {
  CropPdfStudio,
  type CropMarginPercent,
  type CropTargetScope,
} from './canvas/CropPdfStudio';
import { EditPdfStudio } from './canvas/EditPdfStudio';
import { RedactPdfStudio, type RedactBoxItem } from './canvas/RedactPdfStudio';
import { SignPdfStudio } from './canvas/SignPdfStudio';
import type { ActiveSignatureAsset } from './canvas/SignatureModal';

export type VisualToolSlug = 'crop-pdf' | 'edit-pdf' | 'sign-pdf' | 'redact-pdf';

export interface SharedPdfHandoff {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface CompletedExportFile {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  detail?: string;
}

export interface VisualCanvasWorkspaceProps {
  toolSlug: VisualToolSlug;
  initialPdf: SharedPdfHandoff | null;
  onSyncSharedPdf?: (file: File) => Promise<void>;
  onExportComplete: (file: CompletedExportFile) => void;
  onToast?: (
    type: 'success' | 'error' | 'info',
    title: string,
    detail?: string
  ) => void;
}

const VISUAL_TOOL_CONFIG: Record<
  VisualToolSlug,
  {
    name: string;
    heroHeading: string;
    subtitle: string;
    exportLabel: string;
    shortExportLabel: string;
    outputSuffix: string;
  }
> = {
  'crop-pdf': {
    name: 'Crop PDF',
    heroHeading: 'Crop PDF Margins Interactively in Your Browser',
    subtitle:
      'Drag corners, edges, or custom regions directly on the page with live dimensions preview.',
    exportLabel: 'Export Cropped PDF',
    shortExportLabel: 'Export Cropped',
    outputSuffix: 'cropped',
  },
  'edit-pdf': {
    name: 'Edit PDF',
    heroHeading: 'Edit & Annotate PDF Pages Online — Free & Watermark-Free',
    subtitle:
      'Click any existing PDF text or embedded image directly on the page to edit inline, move, resize, or delete — or add new text, images, drawings, shapes, and whiteout.',
    exportLabel: 'Export Edited PDF',
    shortExportLabel: 'Export Edited',
    outputSuffix: 'edited',
  },
  'sign-pdf': {
    name: 'Sign PDF',
    heroHeading: 'Sign PDF Documents Online — 100% Private & Free',
    subtitle:
      'Draw with real-time ink capture, type, or upload your signature — then place in one click or tap directly anywhere on the PDF page.',
    exportLabel: 'Export Signed PDF',
    shortExportLabel: 'Export Signed',
    outputSuffix: 'signed',
  },
  'redact-pdf': {
    name: 'Redact PDF',
    heroHeading: 'Redact PDF Online — Permanent Pixel-Flattened Security',
    subtitle:
      'Search sensitive text or drag boxes directly on the page. Redacted pages are permanently flattened onto fresh bitmaps with scrubbed metadata.',
    exportLabel: 'Export Redacted PDF',
    shortExportLabel: 'Export Redacted',
    outputSuffix: 'redacted',
  },
};

/**
 * Generates a rich 2-page interactive sample PDF containing BOTH vector text blocks
 * (including a top-of-page banner title at y < 0.18 and PII tokens) AND an embedded
 * raster PNG image XObject on Page 1 so users can immediately test clicking, editing,
 * moving, resizing, and deleting existing PDF text & existing PDF images out of the box.
 */
export async function buildSampleVisualPdfBytes(): Promise<Uint8Array> {
  const sampleFiles = await generateSampleFiles();
  const basePdfFile = sampleFiles.find((f) => f.type === 'application/pdf');
  const rawBytes = basePdfFile
    ? await readBlobBytes(basePdfFile)
    : new Uint8Array(await (await PDFDocument.create()).save());

  const pdfDoc = await PDFDocument.load(rawBytes);
  if (pdfDoc.getPageCount() === 0) {
    pdfDoc.addPage([595.28, 841.89]);
  }
  const page1 = pdfDoc.getPage(0);

  // Create a crisp 200x116 RGBA illustration badge stamp and embed as a genuine PNG Image XObject on Page 1
  const imgW = 200;
  const imgH = 116;
  const rgba = new Uint8Array(imgW * imgH * 4);
  for (let y = 0; y < imgH; y++) {
    for (let x = 0; x < imgW; x++) {
      const idx = (y * imgW + x) * 4;
      const isBorder = x < 4 || x >= imgW - 4 || y < 4 || y >= imgH - 4;
      if (isBorder) {
        rgba[idx] = 37;
        rgba[idx + 1] = 99;
        rgba[idx + 2] = 235;
        rgba[idx + 3] = 255;
        continue;
      }

      let r = 238;
      let g = 244;
      let b = 255;

      const distSeal = Math.hypot(x - 46, y - 58);
      if (distSeal <= 28) {
        if (distSeal > 22) {
          r = 5;
          g = 150;
          b = 105;
        } else {
          r = 16;
          g = 185;
          b = 129;
        }
      }

      const inBar1 = x >= 96 && x <= 114 && y >= 54 && y <= 92;
      const inBar2 = x >= 124 && x <= 142 && y >= 38 && y <= 92;
      const inBar3 = x >= 152 && x <= 170 && y >= 24 && y <= 92;
      if (inBar1) {
        r = 59;
        g = 130;
        b = 246;
      } else if (inBar2) {
        r = 29;
        g = 78;
        b = 216;
      } else if (inBar3) {
        r = 15;
        g = 23;
        b = 42;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  const stampPngBytes = encodeRgbaToPng(imgW, imgH, rgba);
  const embeddedStamp = await pdfDoc.embedPng(stampPngBytes);
  page1.drawImage(embeddedStamp, {
    x: 382,
    y: 451,
    width: 152,
    height: 88,
  });

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  page1.drawText(
    'Confidential Ref: SECRET-9482-ABCD  |  Contact: ops@openpdf.app  |  SSN: 999-00-1234',
    {
      x: 44,
      y: 404,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.32, 0.38, 0.48),
    }
  );

  const saved = await pdfDoc.save({ useObjectStreams: true });
  return new Uint8Array(saved);
}

export function VisualCanvasWorkspace({
  toolSlug,
  initialPdf,
  onSyncSharedPdf,
  onExportComplete,
  onToast,
}: VisualCanvasWorkspaceProps) {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(
    initialPdf?.bytes ?? null
  );
  const [pdfName, setPdfName] = useState<string>(
    initialPdf?.name ?? 'document.pdf'
  );
  const [isLoadingSample, setIsLoadingSample] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const [editAnnotations, setEditAnnotations] = useState<PdfAnnotation[]>([]);
  const [signPlacements, setSignPlacements] = useState<PdfSignaturePlacement[]>(
    []
  );
  const [activeSignDraft, setActiveSignDraft] =
    useState<ActiveSignatureAsset | null>(null);
  const [cropConfig, setCropConfig] = useState<{
    marginsPct: CropMarginPercent;
    targetScope: CropTargetScope;
    currentPageIndex: number;
  }>({
    marginsPct: { top: 6, right: 6, bottom: 6, left: 6 },
    targetScope: 'all',
    currentPageIndex: 0,
  });
  const [redactConfig, setRedactConfig] = useState<{
    redactions: RedactBoxItem[];
    fillColor: '#000000' | '#ffffff';
  }>({
    redactions: [],
    fillColor: '#000000',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const controlsRef = useRef<HTMLDivElement | null>(null);
  const lastHandedOffIdRef = useRef<string | null>(initialPdf?.id ?? null);

  useEffect(() => {
    if (!initialPdf) return;
    if (
      pdfBytes &&
      initialPdf.name === pdfName &&
      initialPdf.bytes.byteLength === pdfBytes.byteLength
    ) {
      lastHandedOffIdRef.current = initialPdf.id;
      return;
    }
    if (!pdfBytes || initialPdf.id !== lastHandedOffIdRef.current) {
      lastHandedOffIdRef.current = initialPdf.id;
      setPdfBytes(initialPdf.bytes);
      setPdfName(initialPdf.name);
    }
  }, [initialPdf, pdfBytes, pdfName]);

  const config = VISUAL_TOOL_CONFIG[toolSlug] ?? VISUAL_TOOL_CONFIG['edit-pdf'];

  const handleLoadPdfFile = useCallback(
    async (file: File) => {
      if (
        !file.name.toLowerCase().endsWith('.pdf') &&
        file.type !== 'application/pdf'
      ) {
        onToast?.(
          'error',
          'PDF file required',
          'Please choose a .pdf document for this workspace.'
        );
        return;
      }
      try {
        const bytes = await readBlobBytes(file);
        if (bytes.byteLength < 8) {
          throw new Error('Selected PDF file is empty or truncated.');
        }
        setPdfBytes(bytes);
        setPdfName(file.name);
        if (onSyncSharedPdf) {
          await onSyncSharedPdf(file);
        }
      } catch (err) {
        onToast?.(
          'error',
          'Could not open PDF',
          err instanceof Error ? err.message : 'Invalid PDF file.'
        );
      }
    },
    [onSyncSharedPdf, onToast]
  );

  const handleLoadSamplePdf = useCallback(async () => {
    setIsLoadingSample(true);
    try {
      const sampleBytes = await buildSampleVisualPdfBytes();
      const copyForFile = new Uint8Array(sampleBytes.byteLength);
      copyForFile.set(sampleBytes);
      const sampleFile = new File([copyForFile], '01-verification-packet.pdf', {
        type: 'application/pdf',
      });
      setPdfBytes(sampleBytes);
      setPdfName(sampleFile.name);
      if (onSyncSharedPdf) {
        await onSyncSharedPdf(sampleFile);
      }
      onToast?.(
        'info',
        'Loaded Sample PDF',
        'Includes editable text blocks and an embedded graphic stamp.'
      );
    } catch (err) {
      onToast?.(
        'error',
        'Sample load failed',
        err instanceof Error ? err.message : 'Unable to generate sample PDF.'
      );
    } finally {
      setIsLoadingSample(false);
    }
  }, [onSyncSharedPdf, onToast]);

  const handleSignaturesStateChange = useCallback(
    (
      placements: PdfSignaturePlacement[],
      activeDraft: ActiveSignatureAsset | null
    ) => {
      setSignPlacements(placements);
      setActiveSignDraft(activeDraft);
    },
    []
  );

  const handleExport = useCallback(async () => {
    if (!pdfBytes || isExporting) return;
    setIsExporting(true);
    try {
      const stem =
        sanitizeOutputStem(pdfName.replace(/\.pdf$/i, '')) || 'document';
      const filename = `${stem}-${config.outputSuffix}.pdf`;
      let outBytes: Uint8Array;
      let detail = 'Processed 100% locally in your browser.';

      if (toolSlug === 'sign-pdf') {
        let effectiveSignatures = signPlacements;
        if (effectiveSignatures.length === 0) {
          const fallbackUrl =
            activeSignDraft?.dataUrl ??
            renderTypedSignaturePng('Signed via OpenPDF', '#0f172a', 'script')
              .dataUrl;
          effectiveSignatures = [
            {
              pageIndex: 0,
              x: 0.54,
              y: 0.76,
              width: 0.28,
              height: 0.09,
              dataUrl: fallbackUrl,
            },
          ];
        }
        outBytes = await applySignaturesToPdf(pdfBytes, effectiveSignatures);
        detail = `Applied ${effectiveSignatures.length} signature placement${effectiveSignatures.length === 1 ? '' : 's'}`;
      } else if (toolSlug === 'edit-pdf') {
        outBytes = await applyAnnotationsToPdf(pdfBytes, editAnnotations);
        detail =
          editAnnotations.length > 0
            ? `Applied ${editAnnotations.length} page edit operation${editAnnotations.length === 1 ? '' : 's'}`
            : 'Exported clean PDF copy';
      } else if (toolSlug === 'crop-pdf') {
        const { marginsPct, targetScope, currentPageIndex } = cropConfig;
        outBytes = await cropPdfBytes(pdfBytes, {
          top: marginsPct.top / 100,
          right: marginsPct.right / 100,
          bottom: marginsPct.bottom / 100,
          left: marginsPct.left / 100,
          unit: 'fraction',
          targetPages:
            targetScope === 'current' ? [currentPageIndex] : targetScope,
        });
        detail = 'Applied precision page crop boxes';
      } else {
        outBytes = await redactPdfBytes(pdfBytes, redactConfig.redactions, {
          fillColor: redactConfig.fillColor,
          dpi: 200,
        });
        detail = `Sanitized PDF with ${redactConfig.redactions.length} permanent redaction${redactConfig.redactions.length === 1 ? '' : 's'} & scrubbed metadata`;
      }

      onExportComplete({
        bytes: outBytes,
        filename,
        mimeType: 'application/pdf',
        detail,
      });
    } catch (err) {
      onToast?.(
        'error',
        `${config.name} export failed`,
        err instanceof Error ? err.message : 'Unexpected PDF export error.'
      );
    } finally {
      setIsExporting(false);
    }
  }, [
    pdfBytes,
    isExporting,
    pdfName,
    config,
    toolSlug,
    signPlacements,
    activeSignDraft,
    editAnnotations,
    cropConfig,
    redactConfig,
    onExportComplete,
    onToast,
  ]);

  if (!pdfBytes) {
    return (
      <section className="mx-auto max-w-3xl py-4 sm:py-8">
        <input
          ref={fileInputRef}
          type="file"
          data-agent-input="file"
          data-agent-file-input="primary"
          accept="application/pdf,.pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleLoadPdfFile(file);
          }}
          data-testid="visual-file-input"
          className="hidden"
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleLoadPdfFile(file);
          }}
          className={`rounded-3xl border-2 border-dashed p-6 text-center transition sm:p-10 ${
            isDragOver
              ? 'border-indigo-600 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-950/40'
              : 'border-slate-300 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
            <FileText className="h-7 w-7" />
          </div>

          <h1
            data-testid="hero-tool-heading"
            className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl"
          >
            {config.name}
          </h1>
          <p className="mx-auto mt-1.5 max-w-xl text-sm font-medium text-slate-700 dark:text-slate-200">
            {config.heroHeading}
          </p>
          <p className="mx-auto mt-1 max-w-xl text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            {config.subtitle}
          </p>

          <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <button
              type="button"
              data-testid="visual-choose-pdf"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 sm:w-auto"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span>Select PDF File</span>
            </button>

            <button
              type="button"
              disabled={isLoadingSample}
              data-testid="visual-load-sample"
              data-agent-action="load-sample"
              onClick={() => void handleLoadSamplePdf()}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto"
            >
              {isLoadingSample ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-500" />
              )}
              <span>Load Sample PDF</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            100% Client-Side &amp; Offline Ready · Zero Server Uploads · Free &amp; Unlimited
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        data-agent-input="file"
        data-agent-file-input="primary"
        accept="application/pdf,.pdf"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleLoadPdfFile(file);
        }}
        data-testid="visual-file-input"
        className="hidden"
      />

      {/* Loaded Workspace Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:px-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-bold text-slate-900 dark:text-white sm:text-base">
            {config.name} — {pdfName}
          </h1>
          <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">
            {config.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="btn-replace-pdf"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:text-sm"
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span>Replace PDF</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            data-testid={`btn-export-${toolSlug}`}
            data-agent-action="export"
            onClick={() => void handleExport()}
            className="hidden min-h-11 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 lg:inline-flex"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span>{config.exportLabel}</span>
          </button>
        </div>
      </div>

      {toolSlug === 'sign-pdf' && (
        <SignPdfStudio
          pdfBytes={pdfBytes}
          onSignaturesChange={handleSignaturesStateChange}
          controlsContainerRef={controlsRef}
        />
      )}

      {toolSlug === 'edit-pdf' && (
        <div ref={controlsRef}>
          <EditPdfStudio
            pdfBytes={pdfBytes}
            onAnnotationsChange={setEditAnnotations}
          />
        </div>
      )}

      {toolSlug === 'crop-pdf' && (
        <CropPdfStudio
          pdfBytes={pdfBytes}
          onCropConfigChange={setCropConfig}
          controlsContainerRef={controlsRef}
        />
      )}

      {toolSlug === 'redact-pdf' && (
        <RedactPdfStudio
          pdfBytes={pdfBytes}
          onRedactionsChange={setRedactConfig}
          onToast={onToast}
          controlsContainerRef={controlsRef}
        />
      )}

      {/* Sticky Mobile Primary Action Dock (< lg) */}
      <div
        data-testid="visual-mobile-dock"
        className="safe-dock fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <button
            type="button"
            data-testid="btn-mobile-visual-controls"
            onClick={() => {
              controlsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              });
            }}
            className="studio-mobile-dock-btn inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            <span>Options</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            data-testid="btn-mobile-visual-export"
            data-agent-action="export"
            onClick={() => void handleExport()}
            className="studio-mobile-dock-btn inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50 sm:text-sm"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span className="sm:hidden">{config.shortExportLabel}</span>
            <span className="hidden sm:inline">{config.exportLabel}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

export default VisualCanvasWorkspace;
