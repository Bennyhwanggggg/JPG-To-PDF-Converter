import { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  Download,
  FileUp,
  Loader2,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { getToolMeta } from '../lib/openpdfCatalog';
import { sanitizeOutputStem } from '../lib/pageRanges';
import { validateOpenablePdfFile } from '../lib/pdfEngine';
import { redactPdfBytes } from '../lib/pdfCompressUnlockRedact';
import { cropPdfBytes } from '../lib/pdfCropRotateStamp';
import {
  applyAnnotationsToPdf,
  applySignaturesToPdf,
  renderTypedSignaturePng,
  type PdfAnnotation,
  type PdfSignaturePlacement,
} from '../lib/pdfEditAndSign';
import { encodeRgbaToPng } from '../lib/pngCodec';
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

export type CompletedToolExport = CompletedExportFile;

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

const VISUAL_EXPORT_META: Record<
  VisualToolSlug,
  {
    name: string;
    exportLabel: string;
    shortExportLabel: string;
    outputSuffix: string;
  }
> = {
  'crop-pdf': {
    name: 'Crop PDF',
    exportLabel: 'Export Cropped PDF',
    shortExportLabel: 'Export Cropped',
    outputSuffix: 'cropped',
  },
  'edit-pdf': {
    name: 'Edit PDF',
    exportLabel: 'Export Edited PDF',
    shortExportLabel: 'Export Edited',
    outputSuffix: 'edited',
  },
  'sign-pdf': {
    name: 'Sign PDF',
    exportLabel: 'Export Signed PDF',
    shortExportLabel: 'Export Signed',
    outputSuffix: 'signed',
  },
  'redact-pdf': {
    name: 'Redact PDF',
    exportLabel: 'Export Redacted PDF',
    shortExportLabel: 'Export Redacted',
    outputSuffix: 'redacted',
  },
};

/**
 * Generates a rich 2-page Multi-Font Showcase PDF containing:
 *   1. Bold Navy Serif Heading (`Times-Bold`, `20pt`, `#1e3a8a`, top `y < 0.16`)
 *   2. Form Rows with Bold Labels + Regular Values (`Helvetica-Bold` `"Full Name:"` + `Helvetica` `"Christopher Alexander"` `11pt` `#111827`; `"Date of Birth:"` + `"14/03/1990"`; `"Department:"` + `"Product Engineering"`)
 *   3. Embedded Raster PNG Seal XObject (`x > 0.5`)
 *   4. 4-Line Serif Body Paragraph (`Times-Roman`, `11.5pt`, `1.38` leading, `#1f2937`)
 *   5. Italic Note (`Times-Italic`, `10pt`, `#475569`)
 *   6. Monospace Reference ID (`Courier`, `10pt`, `#0f766e`)
 *   7. Sample PII Footer (`contact@openpdf.example`, `123-45-6789`) for Redact PDF
 */
export async function buildSampleVisualPdfBytes(): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();

  const timesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const timesItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);
  const helvBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helvRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const courier = await pdfDoc.embedFont(StandardFonts.Courier);

  const page1 = pdfDoc.addPage([595.28, 841.89]);
  page1.drawRectangle({
    x: 0,
    y: 0,
    width: 595.28,
    height: 841.89,
    color: rgb(1, 1, 1),
  });

  // 1. Bold Navy Serif Heading (Times-Bold, 20pt, #1e3a8a, y < 0.16)
  page1.drawText('Executive Verification & Architecture Packet', {
    x: 48,
    y: 756,
    size: 20,
    font: timesBold,
    color: rgb(30 / 255, 58 / 255, 138 / 255),
  });

  // Subtle divider line under heading
  page1.drawLine({
    start: { x: 48, y: 740 },
    end: { x: 547, y: 740 },
    thickness: 0.8,
    color: rgb(226 / 255, 232 / 255, 240 / 255),
  });

  // 2. Form Rows with Bold Labels + Regular Values (Helvetica-Bold + Helvetica, 11pt, #111827)
  const formInk = rgb(17 / 255, 24 / 255, 39 / 255);
  page1.drawText('Full Name:', {
    x: 48,
    y: 698,
    size: 11,
    font: helvBold,
    color: formInk,
  });
  page1.drawText('Christopher Alexander', {
    x: 118,
    y: 698,
    size: 11,
    font: helvRegular,
    color: formInk,
  });

  page1.drawText('Date of Birth:', {
    x: 48,
    y: 674,
    size: 11,
    font: helvBold,
    color: formInk,
  });
  page1.drawText('14/03/1990', {
    x: 132,
    y: 674,
    size: 11,
    font: helvRegular,
    color: formInk,
  });

  page1.drawText('Department:', {
    x: 48,
    y: 650,
    size: 11,
    font: helvBold,
    color: formInk,
  });
  page1.drawText('Product Engineering', {
    x: 126,
    y: 650,
    size: 11,
    font: helvRegular,
    color: formInk,
  });

  // 3. Embedded Raster PNG Badge Stamp on right side (x > 0.5)
  const imgW = 196;
  const imgH = 112;
  const rgba = new Uint8Array(imgW * imgH * 4);
  for (let y = 0; y < imgH; y++) {
    for (let x = 0; x < imgW; x++) {
      const idx = (y * imgW + x) * 4;
      const isBorder = x < 3 || x >= imgW - 3 || y < 3 || y >= imgH - 3;
      if (isBorder) {
        rgba[idx] = 30;
        rgba[idx + 1] = 58;
        rgba[idx + 2] = 138;
        rgba[idx + 3] = 255;
        continue;
      }

      let r = 241;
      let g = 245;
      let b = 249;

      const distSeal = Math.hypot(x - 44, y - 56);
      if (distSeal <= 26) {
        if (distSeal > 20) {
          r = 15;
          g = 118;
          b = 110;
        } else {
          r = 20;
          g = 184;
          b = 166;
        }
      }

      const inBar1 = x >= 94 && x <= 112 && y >= 54 && y <= 88;
      const inBar2 = x >= 122 && x <= 140 && y >= 38 && y <= 88;
      const inBar3 = x >= 150 && x <= 168 && y >= 24 && y <= 88;
      if (inBar1) {
        r = 79;
        g = 70;
        b = 229;
      } else if (inBar2) {
        r = 30;
        g = 58;
        b = 138;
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
    x: 396,
    y: 636,
    width: 148,
    height: 84,
  });

  // 4. 4-Line Serif Body Paragraph (Times-Roman, 11.5pt, 1.38 leading = 15.87pt, #1f2937)
  const bodyFontSize = 11.5;
  const bodyStep = bodyFontSize * 1.38;
  const bodyStartBaseline = 586;
  const bodyColor = rgb(31 / 255, 41 / 255, 55 / 255);
  const paragraphLines = [
    'This document certifies that all architectural specifications, client-side cryptographic',
    'controls, and local browser rendering pipelines have been thoroughly audited for strict',
    'zero-upload privacy compliance across modern desktop and mobile browser engines',
    'prior to production release approval by the designated engineering committee.',
  ];
  paragraphLines.forEach((line, idx) => {
    page1.drawText(line, {
      x: 48,
      y: bodyStartBaseline - idx * bodyStep,
      size: bodyFontSize,
      font: timesRoman,
      color: bodyColor,
    });
  });

  // 5. Italic Note (Times-Italic, 10pt, #475569)
  page1.drawText(
    'Note: Amendments to this record must retain consistent typography and reviewer sign-off.',
    {
      x: 48,
      y: 488,
      size: 10,
      font: timesItalic,
      color: rgb(71 / 255, 85 / 255, 105 / 255),
    }
  );

  // 6. Monospace Reference ID (Courier, 10pt, #0f766e)
  page1.drawText('REF-CODE: OPDF-2026-9042-AU', {
    x: 48,
    y: 454,
    size: 10,
    font: courier,
    color: rgb(15 / 255, 118 / 255, 110 / 255),
  });

  // 7. Footer Compliance & Redaction Sample Line
  page1.drawText(
    'Confidential Sample Fixture • contact@openpdf.example • +61 2 9000 1234 • SSN 123-45-6789',
    {
      x: 48,
      y: 44,
      size: 9.5,
      font: helvRegular,
      color: rgb(100 / 255, 116 / 255, 139 / 255),
    }
  );

  // Page 2: Clean Authorization & Sign-Off Sheet
  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawRectangle({
    x: 0,
    y: 0,
    width: 595.28,
    height: 841.89,
    color: rgb(1, 1, 1),
  });
  page2.drawText('Schedule B — Release Sign-Off & Attestation', {
    x: 48,
    y: 756,
    size: 18,
    font: timesBold,
    color: rgb(30 / 255, 58 / 255, 138 / 255),
  });
  page2.drawText(
    'Authorized reviewers may place an electronic signature or stamp below to finalize approval.',
    {
      x: 48,
      y: 716,
      size: 11.5,
      font: timesRoman,
      color: bodyColor,
    }
  );
  page2.drawLine({
    start: { x: 310, y: 180 },
    end: { x: 530, y: 180 },
    thickness: 1,
    color: rgb(148 / 255, 163 / 255, 184 / 255),
  });
  page2.drawText('Authorized Signature & Date', {
    x: 310,
    y: 164,
    size: 9.5,
    font: helvRegular,
    color: rgb(100 / 255, 116 / 255, 139 / 255),
  });

  pdfDoc.setTitle('Confidential Sample Packet');
  pdfDoc.setAuthor('OpenPDF Studio');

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
  const spec = getToolMeta(toolSlug);
  const meta = VISUAL_EXPORT_META[toolSlug] ?? VISUAL_EXPORT_META['edit-pdf'];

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
  const [signPlacements, setSignPlacements] = useState<PdfSignaturePlacement[]>([]);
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
  const exportingRef = useRef<boolean>(false);
  const loadingSampleRef = useRef<boolean>(false);
  const lastHandedOffIdRef = useRef<string | null>(initialPdf?.id ?? null);
  const syncedLocalFileKeyRef = useRef<string | null>(
    initialPdf ? `${initialPdf.name}:${initialPdf.bytes.byteLength}` : null
  );

  useEffect(() => {
    if (!initialPdf) return;
    if (initialPdf.id === lastHandedOffIdRef.current) return;
    lastHandedOffIdRef.current = initialPdf.id;
    const incomingKey = `${initialPdf.name}:${initialPdf.bytes.byteLength}`;
    if (pdfBytes && syncedLocalFileKeyRef.current === incomingKey) {
      return;
    }
    syncedLocalFileKeyRef.current = incomingKey;
    setPdfBytes(initialPdf.bytes);
    setPdfName(initialPdf.name);
  }, [initialPdf, pdfBytes]);

  const handleLoadPdfFile = useCallback(
    async (file: File) => {
      try {
        const { bytes } = await validateOpenablePdfFile(file);
        syncedLocalFileKeyRef.current = `${file.name}:${bytes.byteLength}`;
        setPdfBytes(bytes);
        setPdfName(file.name);
        setEditAnnotations([]);
        setSignPlacements([]);
        setRedactConfig((prev) => ({ ...prev, redactions: [] }));
        onToast?.('success', 'PDF loaded locally');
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
    if (loadingSampleRef.current) return;
    loadingSampleRef.current = true;
    setIsLoadingSample(true);
    try {
      const sampleBytes = await buildSampleVisualPdfBytes();
      const copyForFile = new Uint8Array(sampleBytes.byteLength);
      copyForFile.set(sampleBytes);
      const sampleFile = new File([copyForFile], 'openpdf-sample-packet.pdf', {
        type: 'application/pdf',
      });
      syncedLocalFileKeyRef.current = `${sampleFile.name}:${sampleBytes.byteLength}`;
      setPdfBytes(sampleBytes);
      setPdfName(sampleFile.name);
      setEditAnnotations([]);
      setSignPlacements([]);
      setRedactConfig((prev) => ({ ...prev, redactions: [] }));
      onToast?.('success', 'Sample PDF loaded');
      if (onSyncSharedPdf) {
        await onSyncSharedPdf(sampleFile);
      }
    } catch (err) {
      onToast?.(
        'error',
        'Sample load failed',
        err instanceof Error ? err.message : 'Unable to generate sample PDF.'
      );
    } finally {
      loadingSampleRef.current = false;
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
    if (!pdfBytes || isExporting || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    try {
      const stem =
        sanitizeOutputStem(pdfName.replace(/\.pdf$/i, '')) || 'document';
      const filename = `${stem}-${meta.outputSuffix}.pdf`;
      let outBytes: Uint8Array;
      let detail = 'Processed locally in browser';

      if (toolSlug === 'sign-pdf') {
        let effectiveSignatures = signPlacements;
        if (effectiveSignatures.length === 0) {
          const fallbackDataUrl =
            activeSignDraft?.dataUrl ??
            renderTypedSignaturePng('Authorized Signer', '#0f172a', 'script').dataUrl;
          effectiveSignatures = [
            {
              pageIndex: 0,
              x: 0.54,
              y: 0.76,
              width: 0.3,
              height: 0.09,
              dataUrl: fallbackDataUrl,
            },
          ];
        }
        outBytes = await applySignaturesToPdf(pdfBytes, effectiveSignatures);
        detail = `${effectiveSignatures.length} signature${effectiveSignatures.length === 1 ? '' : 's'} applied`;
      } else if (toolSlug === 'edit-pdf') {
        outBytes = await applyAnnotationsToPdf(pdfBytes, editAnnotations);
        detail =
          editAnnotations.length > 0
            ? `${editAnnotations.length} edit operation${editAnnotations.length === 1 ? '' : 's'} applied`
            : 'Clean PDF exported';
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
        detail = `Cropped (${targetScope})`;
      } else {
        if (redactConfig.redactions.length === 0) {
          onToast?.(
            'error',
            'Add at least one redaction box',
            'Drag on the page or use Find / PII chips before exporting.'
          );
          return;
        }
        outBytes = await redactPdfBytes(pdfBytes, redactConfig.redactions, {
          fillColor: redactConfig.fillColor,
          dpi: 200,
        });
        detail = `${redactConfig.redactions.length} redaction${redactConfig.redactions.length === 1 ? '' : 's'} flattened & metadata scrubbed`;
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
        `${meta.name} export failed`,
        err instanceof Error ? err.message : 'Unexpected PDF export error.'
      );
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  }, [
    pdfBytes,
    isExporting,
    pdfName,
    meta,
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
      <section className="mx-auto max-w-2xl py-4 sm:py-8">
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
          data-testid="empty-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragOver(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleLoadPdfFile(file);
          }}
          className={`rounded-3xl border border-dashed p-8 text-center transition sm:p-12 ${
            isDragOver
              ? 'border-indigo-600 bg-indigo-50/60 dark:border-indigo-400 dark:bg-indigo-950/30'
              : 'border-slate-300 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <h1
            data-testid="hero-tool-heading"
            className="text-xl font-extrabold tracking-tight text-balance text-slate-900 sm:text-3xl dark:text-white"
          >
            {meta.name}
          </h1>
          <p className="mx-auto mt-2.5 max-w-lg text-xs text-pretty text-slate-500 sm:text-sm dark:text-slate-400">
            {spec?.description ?? '100% local in-browser PDF studio.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="visual-choose-pdf"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
            >
              <FileUp className="h-4 w-4 shrink-0" />
              <span>Select PDF File</span>
            </button>

            <button
              type="button"
              disabled={isLoadingSample}
              data-testid="visual-load-sample"
              data-agent-action="load-sample"
              onClick={() => void handleLoadSamplePdf()}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {isLoadingSample ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              )}
              <span>Load Sample PDF</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        const file = e.dataTransfer.files?.[0];
        if (file) void handleLoadPdfFile(file);
      }}
      className="pb-mobile-dock space-y-3"
    >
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

      {/* Minimalist Single-Row Studio Header Bar */}
      <div className="mx-auto flex w-full max-w-[860px] items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/90 px-3 py-1.5 shadow-xs backdrop-blur-md sm:px-3.5 sm:py-2 dark:border-slate-800 dark:bg-slate-900/90">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
          <h1 className="shrink-0 text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
            {meta.name}
          </h1>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
            /
          </span>
          <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            {pdfName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="btn-replace-pdf"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 lg:min-h-9 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0" />
            <span>Replace</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            data-testid={`btn-export-${toolSlug}`}
            data-agent-action="export"
            onClick={() => void handleExport()}
            className="hidden min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50 lg:inline-flex dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{meta.exportLabel}</span>
          </button>
        </div>
      </div>

      {/* Active Canvas Studio */}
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

      {/* Clean Mobile Bottom Action Dock (< lg) */}
      <div
        data-testid="visual-mobile-dock"
        className="safe-dock fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-950/95"
      >
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2">
          <button
            type="button"
            data-testid="btn-mobile-visual-controls"
            onClick={() =>
              controlsRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'start',
              })
            }
            className="studio-mobile-dock-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <SlidersHorizontal className="h-4 w-4 shrink-0" />
            <span>Tools</span>
          </button>

          <button
            type="button"
            disabled={isExporting}
            data-testid="btn-mobile-visual-export"
            data-agent-action="export"
            onClick={() => void handleExport()}
            className="studio-mobile-dock-btn inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-45 sm:text-sm dark:bg-white dark:text-slate-900"
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4 shrink-0" />
            )}
            <span className="sm:hidden">{meta.shortExportLabel}</span>
            <span className="hidden sm:inline">{meta.exportLabel}</span>
          </button>
        </div>
      </div>
    </section>
  );
}

export default VisualCanvasWorkspace;
