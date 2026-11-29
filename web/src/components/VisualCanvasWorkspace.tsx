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
import { redactPdfBytes } from '../lib/pdfCompressUnlockRedact';
import { cropPdfBytes } from '../lib/pdfCropRotateStamp';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  encodeRgbaToPng,
  type PdfAnnotation,
  type PdfSignaturePlacement,
} from '../lib/pdfEditAndSign';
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
  initialPdf?: SharedPdfHandoff | null;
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
    heroHeading: 'Edit & Reflow PDF Pages Online — Free & Watermark-Free',
    subtitle:
      'Click any existing PDF form field, multi-line paragraph, or embedded image directly on the page to edit & reflow inline, or click-and-drag to add new text, images, drawings, shapes, and whiteout.',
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

function sanitizeFilenameStem(rawName: string, fallback = 'document'): string {
  const base = (rawName || '')
    .replace(/\.pdf$/i, '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || fallback;
}

async function readPdfFileBytes(file: Blob): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    const ab = await file.arrayBuffer();
    return new Uint8Array(ab);
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(new Uint8Array(reader.result));
      } else {
        reject(new Error('Unable to read PDF bytes.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error.'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Generates a realistic 2-page sample PDF on the fly containing:
 *  - Top-of-page bold banner title (`y < 0.18`)
 *  - Realistic stacked form fields (`Full Name: Christopher Alexander`, `Date of Birth: 14/03/1990`, `Department: Product Engineering`)
 *  - A 3-line flowing body paragraph (merged into a single multi-line reflowable paragraph block!)
 *  - An embedded crisp 200x116 PNG badge image XObject on Page 1
 *  - Confidential PII tokens (email + SSN) + metadata for Redact PDF verification
 */
export async function createRichSamplePdfForCanvas(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('OpenPDF Confidential Sample Packet');
  pdfDoc.setAuthor('OpenPDF Studio');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Page 1 — Application Form + 3-Line Reflowable Paragraph + Embedded PNG Badge
  const page1 = pdfDoc.addPage([595.28, 841.89]);

  // Top Header Title (y_norm ~ 0.08 < 0.18)
  page1.drawText('OPENPDF APPLICATION & VERIFICATION PACKET', {
    x: 48,
    y: 774,
    size: 16,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  // Realistic Form Fields (stacked separate editable field rows)
  page1.drawText('Full Name: Christopher Alexander', {
    x: 48,
    y: 720,
    size: 12,
    font: fontRegular,
    color: rgb(0.08, 0.11, 0.18),
  });
  page1.drawText('Date of Birth: 14/03/1990', {
    x: 48,
    y: 694,
    size: 12,
    font: fontRegular,
    color: rgb(0.08, 0.11, 0.18),
  });
  page1.drawText('Department: Product Engineering', {
    x: 48,
    y: 668,
    size: 12,
    font: fontRegular,
    color: rgb(0.08, 0.11, 0.18),
  });

  // Crisp 200x116 RGBA illustration badge stamp embedded as a genuine PNG Image XObject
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
    x: 392,
    y: 656,
    width: 152,
    height: 88,
  });

  // 3-Line Flowing Prose Paragraph (groups into ONE single multi-line reflowable paragraph block!)
  page1.drawText(
    'This document certifies that the applicant named above has completed identity verification and',
    {
      x: 48,
      y: 608,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.12, 0.16, 0.24),
    }
  );
  page1.drawText(
    'agrees to uphold all security, privacy, and engineering standards established across the',
    {
      x: 48,
      y: 592,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.12, 0.16, 0.24),
    }
  );
  page1.drawText(
    'organization effective immediately upon signature and approval.',
    {
      x: 48,
      y: 576,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.12, 0.16, 0.24),
    }
  );

  // Section 2 + PII strip for Redact PDF
  page1.drawText('SECTION 2 — COMPLIANCE & SIGNATURE AUTHORIZATION', {
    x: 48,
    y: 486,
    size: 12.5,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });

  page1.drawText(
    'Confidential Ref: SECRET-9482-ABCD  |  Contact: contact@openpdf.example  |  SSN: 123-45-6789',
    {
      x: 48,
      y: 458,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.32, 0.38, 0.48),
    }
  );

  // Page 2 — Multi-page Verification & Sign-Off Schedule
  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawText('PAGE 2 — SCHEDULE OF DELIVERABLES & FINAL APPROVAL', {
    x: 48,
    y: 774,
    size: 15,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  page2.drawText('Reviewer Status: Pending Final Sign-Off', {
    x: 48,
    y: 726,
    size: 12,
    font: fontRegular,
    color: rgb(0.12, 0.16, 0.24),
  });
  page2.drawText(
    'All processing runs 100% locally in WebAssembly & Canvas with zero external uploads.',
    {
      x: 48,
      y: 696,
      size: 11.5,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.34),
    }
  );

  const saved = await pdfDoc.save({ useObjectStreams: true });
  return new Uint8Array(saved);
}

export const buildSampleVisualPdfBytes = createRichSamplePdfForCanvas;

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

  // Avoid resetting active Studio state when `onSyncSharedPdf` echoes the exact PDF we just loaded locally
  useEffect(() => {
    if (!initialPdf) return;
    if (initialPdf.id === lastHandedOffIdRef.current) return;
    lastHandedOffIdRef.current = initialPdf.id;

    if (
      pdfBytes &&
      initialPdf.name === pdfName &&
      initialPdf.bytes.byteLength === pdfBytes.byteLength
    ) {
      return;
    }

    setPdfBytes(initialPdf.bytes);
    setPdfName(initialPdf.name);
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
        const bytes = await readPdfFileBytes(file);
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
      const sampleBytes = await createRichSamplePdfForCanvas();
      const copyForFile = new Uint8Array(sampleBytes.byteLength);
      copyForFile.set(sampleBytes);
      const sampleFile = new File([copyForFile], 'openpdf-sample-packet.pdf', {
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
        'Includes form fields, a 3-line reflowable paragraph, and an embedded graphic stamp.'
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
      const stem = sanitizeFilenameStem(pdfName, 'document');
      const filename = `${stem}-${config.outputSuffix}.pdf`;
      let outBytes: Uint8Array;
      let detail = 'Processed 100% locally in your browser.';

      if (toolSlug === 'sign-pdf') {
        let effectiveSignatures = signPlacements;
        if (effectiveSignatures.length === 0 && activeSignDraft) {
          effectiveSignatures = [
            {
              pageIndex: 0,
              x: 0.54,
              y: 0.72,
              width: 0.28,
              height: 0.09,
              dataUrl: activeSignDraft.dataUrl,
            },
          ];
        }
        if (effectiveSignatures.length === 0) {
          onToast?.(
            'error',
            'Signature required',
            'Draw, type, or upload your signature and place it onto the page first.'
          );
          setIsExporting(false);
          return;
        }
        outBytes = await applySignaturesToPdf(pdfBytes, effectiveSignatures);
        detail = `Applied ${effectiveSignatures.length} signature placement${effectiveSignatures.length === 1 ? '' : 's'}.`;
      } else if (toolSlug === 'edit-pdf') {
        outBytes = await applyAnnotationsToPdf(pdfBytes, editAnnotations);
        detail =
          editAnnotations.length > 0
            ? `Applied ${editAnnotations.length} page edit operation${editAnnotations.length === 1 ? '' : 's'}.`
            : 'Exported clean PDF copy.';
      } else if (toolSlug === 'crop-pdf') {
        const { marginsPct, targetScope, currentPageIndex } = cropConfig;
        outBytes = await cropPdfBytes(
          pdfBytes,
          {
            topPct: marginsPct.top,
            rightPct: marginsPct.right,
            bottomPct: marginsPct.bottom,
            leftPct: marginsPct.left,
            target: targetScope,
            currentPageIndex,
            top: marginsPct.top / 100,
            right: marginsPct.right / 100,
            bottom: marginsPct.bottom / 100,
            left: marginsPct.left / 100,
            unit: 'fraction',
            targetPages: targetScope === 'current' ? [currentPageIndex] : targetScope,
          } as unknown as Parameters<typeof cropPdfBytes>[1]
        );
        detail = 'Applied precision page crop boxes.';
      } else {
        if (redactConfig.redactions.length === 0) {
          onToast?.(
            'error',
            'Add at least one redaction box',
            'Draw a box on the page or use Search / PII chips above before exporting.'
          );
          setIsExporting(false);
          return;
        }
        const redactRes = await redactPdfBytes(
          pdfBytes,
          redactConfig.redactions.map((r) => ({
            ...r,
            label: r.label ?? r.matchedText ?? 'Redaction area',
          })),
          {
            fillColor:
              redactConfig.fillColor === '#ffffff' ? 'white' : 'black',
            dpi: 180,
          } as unknown as Parameters<typeof redactPdfBytes>[2]
        );
        outBytes =
          redactRes instanceof Uint8Array
            ? redactRes
            : (redactRes as { bytes: Uint8Array }).bytes;
        detail = `Sanitized PDF with ${redactConfig.redactions.length} permanent redaction${redactConfig.redactions.length === 1 ? '' : 's'} & scrubbed metadata.`;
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
              ? 'border-blue-600 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/40'
              : 'border-slate-300 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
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
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 sm:w-auto"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span>Select PDF File</span>
            </button>

            <button
              type="button"
              disabled={isLoadingSample}
              data-testid="visual-load-sample"
              onClick={() => void handleLoadSamplePdf()}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:w-auto"
            >
              {isLoadingSample ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              )}
              <span>Load Sample PDF</span>
            </button>
          </div>

          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            100% Client-Side Processing · Zero Server Uploads · Free &amp; Unlimited
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="pb-mobile-dock min-w-0 space-y-4">
      <input
        ref={fileInputRef}
        type="file"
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
            onClick={() => void handleExport()}
            className="hidden min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50 lg:inline-flex"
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
        <div ref={controlsRef} className="min-w-0">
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
        className="compact-landscape-dock safe-bottom safe-x fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t border-slate-200/90 bg-white/95 py-2.5 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-950/95"
      >
        <button
          type="button"
          data-testid="btn-mobile-visual-controls"
          onClick={() => {
            controlsRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold whitespace-nowrap text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          <span>Options</span>
        </button>

        <button
          type="button"
          disabled={isExporting}
          data-testid="btn-mobile-visual-export"
          onClick={() => void handleExport()}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-extrabold whitespace-nowrap text-white shadow-sm hover:bg-blue-700 disabled:opacity-45 sm:text-sm"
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
    </section>
  );
}

export default VisualCanvasWorkspace;
