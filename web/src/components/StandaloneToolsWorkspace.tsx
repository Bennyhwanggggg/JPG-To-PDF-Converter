import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  EyeOff,
  FileUp,
  GitCompare,
  LockOpen,
  Minimize2,
  RefreshCw,
  RotateCw,
  Sparkles,
  Trash2,
  Upload,
  VideoOff,
} from 'lucide-react';
import { formatBytes } from '../lib/fileShare';
import { decodeImageFrames, detectFileFormat } from '../lib/imageCodecs';
import { getToolMeta } from '../lib/openpdfCatalog';
import { sanitizeOutputStem } from '../lib/pageRanges';
import {
  UnlockPdfError,
  clampViewportScale,
  compressPdfBytes,
  encodeRgbaToPngBytes,
  unlockPdfBytes,
  type CompressPdfResult,
  type PdfCompressionLevel,
} from '../lib/pdfCompressUnlockRedact';
import {
  rotatePdfBytes,
  stampPageNumbers,
  stampWatermark,
  type PageNumberFormatStyle,
  type PageNumberPosition,
  type RotateTargetFilter,
  type WatermarkPlacement,
} from '../lib/pdfCropRotateStamp';
import {
  buildComparisonReportPdf,
  comparePdfDocuments,
  convertHtmlToPdfBytes,
  diffRgbaBuffers,
  enhanceScanRgba,
  type PdfComparisonSummary,
  type ScanFilterMode,
} from '../lib/pdfScanHtmlCompare';
import { getPdfJs } from '../lib/pdfWorker';
import {
  generateSampleComparePair,
  generateSampleScanPhoto,
  generateSingleSamplePdfFile,
} from '../lib/sampleFiles';
import type { RotationAngle } from '../types/studio';
import type { SharedPdfHandoff } from './VisualCanvasWorkspace';

export interface CompletedToolExport {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  summary: string;
}

export type StandaloneToolSlug =
  | 'compress-pdf'
  | 'unlock-pdf'
  | 'pdf-scanner'
  | 'html-to-pdf'
  | 'compare-pdf'
  | 'rotate-pdf'
  | 'page-numbers'
  | 'watermark-pdf';

interface StandaloneToolsWorkspaceProps {
  toolSlug: StandaloneToolSlug;
  initialPdf: SharedPdfHandoff | null;
  sharedWorkspacePageCount?: number;
  onSyncSharedPdf: (file: File) => Promise<void>;
  onExportComplete: (result: CompletedToolExport) => void;
  onError: (message: string) => void;
}

interface ScanPageItem {
  id: string;
  name: string;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  filter: ScanFilterMode;
  rotation: RotationAngle;
  previewUrl: string;
}

const HTML_TEMPLATES: Record<'invoice' | 'resume' | 'report', { label: string; html: string }> = {
  invoice: {
    label: 'Invoice',
    html: `<!doctype html>
<html>
<body>
  <h1>INVOICE #INV-2026-084</h1>
  <p><strong>Issued by:</strong> Horizon Digital Studio Pty Ltd &bull; Sydney, NSW</p>
  <p><strong>Bill to:</strong> Acme Cloud Operations &bull; Due: 14 Days Net</p>
  <hr />
  <h2>Line Items</h2>
  <table>
    <tr><th>Description</th><th>Qty</th><th>Unit Price</th><th>Amount</th></tr>
    <tr><td>Client-Side Document Workflow Architecture</td><td>1</td><td>$2,400.00</td><td>$2,400.00</td></tr>
    <tr><td>Mobile Safari Accessibility &amp; Touch QA</td><td>1</td><td>$1,150.00</td><td>$1,150.00</td></tr>
    <tr><td>Static SEO Route Pre-Rendering Setup</td><td>1</td><td>$850.00</td><td>$850.00</td></tr>
  </table>
  <h3>Total Due: $4,400.00 AUD (GST Inclusive)</h3>
  <p>Generated 100% client-side with OpenPDF.</p>
</body>
</html>`,
  },
  resume: {
    label: 'Resume',
    html: `<!doctype html>
<html>
<body>
  <h1>Alex Rivera — Staff Frontend Engineer</h1>
  <p>Sydney, Australia &bull; alex.rivera@example.com</p>
  <hr />
  <h2>Experience</h2>
  <ul>
    <li>Architected a zero-upload 17-tool client-side PDF suite for desktop and Mobile Safari.</li>
    <li>Reduced PDF rasterization memory footprint by 62% with bounded canvas viewports.</li>
  </ul>
</body>
</html>`,
  },
  report: {
    label: 'Report',
    html: `<!doctype html>
<html>
<body>
  <h1>Q4 Security &amp; Privacy Architecture Brief</h1>
  <p><strong>Version 3.0</strong> &bull; Public Specification</p>
  <hr />
  <h2>Core Guarantees</h2>
  <ol>
    <li>Zero network transmission during file inspection, decryption, redaction, or export.</li>
    <li>Permanent bitmap flattening on redacted pages paired with full PDF metadata scrubbing.</li>
  </ol>
</body>
</html>`,
  },
};

function sanitizeHtmlForPreview(rawHtml: string): string {
  const safe = rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<(iframe|object|embed|applet|meta)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return `<style>
    :root { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.55; }
    body { margin: 20px; background: #fff; color: #0f172a; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; font-size: 13px; }
    th { background: #f1f5f9; }
  </style>${safe}`;
}

function rgbaToDataUrl(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): string {
  const pngBytes = encodeRgbaToPngBytes(rgba, w, h);
  let bin = '';
  for (let i = 0; i < pngBytes.length; i++) bin += String.fromCharCode(pngBytes[i]);
  return `data:image/png;base64,${btoa(bin)}`;
}

function renderEnhancedPreview(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  filter: ScanFilterMode,
): string {
  const enhanced = enhanceScanRgba(rgba, w, h, filter);
  return rgbaToDataUrl(enhanced, w, h);
}

export const StandaloneToolsWorkspace: React.FC<StandaloneToolsWorkspaceProps> = ({
  toolSlug,
  initialPdf,
  sharedWorkspacePageCount = 0,
  onSyncSharedPdf,
  onExportComplete,
  onError,
}) => {
  const meta = getToolMeta(toolSlug)!;
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const scanFileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputARef = useRef<HTMLInputElement | null>(null);
  const compareInputBRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [isBusy, setIsBusy] = useState(false);

  const acceptsSharedSinglePdf =
    toolSlug === 'compress-pdf' ||
    toolSlug === 'unlock-pdf' ||
    toolSlug === 'rotate-pdf' ||
    toolSlug === 'page-numbers' ||
    toolSlug === 'watermark-pdf';

  const [pdfName, setPdfName] = useState<string>(
    acceptsSharedSinglePdf && initialPdf ? initialPdf.name : '',
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(
    acceptsSharedSinglePdf && initialPdf ? initialPdf.bytes : null,
  );
  const [handedOffId, setHandedOffId] = useState<string | null>(
    acceptsSharedSinglePdf && initialPdf ? initialPdf.id : null,
  );

  useEffect(() => {
    if (acceptsSharedSinglePdf && initialPdf && (!pdfBytes || initialPdf.id !== handedOffId)) {
      setPdfName(initialPdf.name);
      setPdfBytes(initialPdf.bytes);
      setHandedOffId(initialPdf.id);
      setCompressResult(null);
      setUnlockNeedsPassword(false);
      setUnlockErrorMsg(null);
    }
  }, [acceptsSharedSinglePdf, handedOffId, initialPdf, pdfBytes]);

  // 1. COMPRESS
  const [compressLevel, setCompressLevel] = useState<PdfCompressionLevel>(() => {
    if (typeof window !== 'undefined') {
      const lvl = new URLSearchParams(window.location.search).get('level');
      if (lvl === 'recommended' || lvl === 'extreme' || lvl === 'lossless') {
        return lvl;
      }
    }
    return 'recommended';
  });
  const [compressResult, setCompressResult] = useState<CompressPdfResult | null>(null);

  // 2. UNLOCK
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockNeedsPassword, setUnlockNeedsPassword] = useState(false);
  const [unlockErrorMsg, setUnlockErrorMsg] = useState<string | null>(null);

  // 3. ROTATE / PAGE NUMBERS / WATERMARK
  const [rotateTarget, setRotateTarget] = useState<RotateTargetFilter>('all');
  const [rotateDelta, setRotateDelta] = useState<90 | -90 | 180>(90);

  const [pnPosition, setPnPosition] = useState<PageNumberPosition>('bottom-center');
  const [pnFormat, setPnFormat] = useState<PageNumberFormatStyle>('page-x-of-n');
  const [pnStartPage, setPnStartPage] = useState(1);
  const [pnStartNumber, setPnStartNumber] = useState(1);
  const [pnFontSize, setPnFontSize] = useState(11);
  const [pnMarginPt, setPnMarginPt] = useState(24);
  const [pnColor, setPnColor] = useState('#1e293b');

  const [wmKind, setWmKind] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmLogoBytes, setWmLogoBytes] = useState<Uint8Array | null>(null);
  const [wmPlacement, setWmPlacement] = useState<WatermarkPlacement>('diagonal');
  const [wmOpacity, setWmOpacity] = useState(0.24);
  const [wmAngle, setWmAngle] = useState(-35);
  const [wmFontSize, setWmFontSize] = useState(44);
  const [wmColor, setWmColor] = useState('#dc2626');

  // 4. SCANNER
  const [scans, setScans] = useState<ScanPageItem[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // 5. HTML TO PDF
  const [htmlCode, setHtmlCode] = useState<string>(HTML_TEMPLATES.invoice.html);
  const [htmlMobileTab, setHtmlMobileTab] = useState<'code' | 'preview'>('code');
  const [htmlPageSize, setHtmlPageSize] = useState<'a4' | 'letter'>('a4');
  const [htmlOrientation, setHtmlOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [htmlMarginPt, setHtmlMarginPt] = useState(44);

  // 6. COMPARE PDF
  const [docA, setDocA] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [docB, setDocB] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [comparison, setComparison] = useState<PdfComparisonSummary | null>(null);
  const [visualDiffPreviews, setVisualDiffPreviews] = useState<
    Array<{ urlA: string; urlB: string; urlDiff: string }>
  >([]);
  const [compareTab, setCompareTab] = useState<'visual' | 'text'>('visual');

  const stopCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera, toolSlug]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Live camera API unavailable here. Use Take Photo / Upload or Load Sample Document Photo.',
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode } },
          audio: false,
        });
        mediaStreamRef.current = stream;
        setCameraOpen(true);
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => {});
          }
        });
      } catch {
        setCameraError(
          'Camera permission denied or no camera detected. Use Take Photo / Upload or Load Sample Document Photo.',
        );
      }
    },
    [stopCamera],
  );

  const handleSelectSinglePdf = async (file: File) => {
    setIsBusy(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setPdfName(file.name);
      setPdfBytes(bytes);
      setCompressResult(null);
      setUnlockErrorMsg(null);

      if (toolSlug === 'unlock-pdf') {
        try {
          const unlocked = await unlockPdfBytes(bytes, '');
          setUnlockNeedsPassword(false);
          const stem = sanitizeOutputStem(file.name.replace(/\.[^.]+$/, ''), 'openpdf');
          onExportComplete({
            bytes: unlocked.bytes,
            filename: `${stem}-unlocked.pdf`,
            mimeType: 'application/pdf',
            summary: `Unlocked (${unlocked.pageCount} pages, ${unlocked.unlockedMode})`,
          });
        } catch (err) {
          if (err instanceof UnlockPdfError && err.code === 'PASSWORD_REQUIRED') {
            setUnlockNeedsPassword(true);
          } else if (err instanceof UnlockPdfError) {
            setUnlockErrorMsg(err.message);
          }
        }
      } else {
        await onSyncSharedPdf(file);
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSingleSample = async () => {
    setIsBusy(true);
    try {
      const sample = await generateSingleSamplePdfFile();
      await handleSelectSinglePdf(sample);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCompress = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const res = await compressPdfBytes(pdfBytes, { level: compressLevel });
      setCompressResult(res);
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: res.bytes,
        filename: `${stem}-compressed.pdf`,
        mimeType: 'application/pdf',
        summary: `${formatBytes(res.originalBytes)} → ${formatBytes(res.compressedBytes)} (${res.savedPercent}% saved)`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunUnlock = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    setUnlockErrorMsg(null);
    try {
      const res = await unlockPdfBytes(pdfBytes, unlockPassword);
      setUnlockNeedsPassword(false);
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: res.bytes,
        filename: `${stem}-unlocked.pdf`,
        mimeType: 'application/pdf',
        summary: `Decrypted ${res.pageCount} page(s) locally`,
      });
    } catch (err) {
      if (err instanceof UnlockPdfError) {
        setUnlockNeedsPassword(
          err.code === 'PASSWORD_REQUIRED' || err.code === 'INCORRECT_PASSWORD',
        );
        setUnlockErrorMsg(err.message);
      } else {
        setUnlockErrorMsg(err instanceof Error ? err.message : 'Unable to unlock PDF.');
      }
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunRotateExport = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const out = await rotatePdfBytes(pdfBytes, { delta: rotateDelta, target: rotateTarget });
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: out,
        filename: `${stem}-rotated.pdf`,
        mimeType: 'application/pdf',
        summary: `Rotated ${rotateTarget} (${rotateDelta}°)`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rotation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunPageNumbersExport = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const out = await stampPageNumbers(pdfBytes, {
        position: pnPosition,
        format: pnFormat,
        startPage: pnStartPage,
        startNumber: pnStartNumber,
        fontSize: pnFontSize,
        marginPt: pnMarginPt,
        color: pnColor,
      });
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: out,
        filename: `${stem}-numbered.pdf`,
        mimeType: 'application/pdf',
        summary: `Page numbers (${pnPosition})`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Page numbering failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunWatermarkExport = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const out = await stampWatermark(pdfBytes, {
        text: wmKind === 'text' ? wmText || 'CONFIDENTIAL' : undefined,
        imageBytes: wmKind === 'image' && wmLogoBytes ? wmLogoBytes : undefined,
        placement: wmPlacement,
        opacity: wmOpacity,
        rotationDeg: wmAngle,
        fontSize: wmFontSize,
        color: wmColor,
      });
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: out,
        filename: `${stem}-watermarked.pdf`,
        mimeType: 'application/pdf',
        summary: `Watermark (${wmPlacement})`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Watermark failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const addScanFiles = async (files: FileList | File[]) => {
    setIsBusy(true);
    try {
      const added: ScanPageItem[] = [];
      for (const file of Array.from(files)) {
        const raw = new Uint8Array(await file.arrayBuffer());
        const fmt = detectFileFormat(raw, file.name, file.type);
        const imgFmt = fmt && fmt !== 'pdf' ? fmt : 'jpeg';
        const frames = await decodeImageFrames(raw, file.name, imgFmt);
        for (const frame of frames) {
          const resp = await fetch(frame.thumbnailUrl);
          const blob = await resp.blob();
          const bmp = await createImageBitmap(blob);
          const c = document.createElement('canvas');
          c.width = bmp.width;
          c.height = bmp.height;
          try {
            const ctx = c.getContext('2d')!;
            ctx.drawImage(bmp, 0, 0);
            const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, c.width, c.height).data);
            const filter: ScanFilterMode = 'magic-color';
            added.push({
              id: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              width: c.width,
              height: c.height,
              rgba,
              filter,
              rotation: 0,
              previewUrl: renderEnhancedPreview(rgba, c.width, c.height, filter),
            });
          } finally {
            c.width = 0;
            c.height = 0;
            bmp.close();
          }
        }
      }
      setScans((prev) => [...prev, ...added]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to decode scan photo.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSampleScan = () => {
    const sample = generateSampleScanPhoto();
    const filter: ScanFilterMode = 'magic-color';
    setScans((prev) => [
      ...prev,
      {
        id: `sample_scan_${Date.now()}`,
        name: sample.name,
        width: sample.width,
        height: sample.height,
        rgba: sample.rgba,
        filter,
        rotation: 0,
        previewUrl: renderEnhancedPreview(sample.rgba, sample.width, sample.height, filter),
      },
    ]);
  };

  const handleExportScans = async () => {
    if (scans.length === 0) return;
    setIsBusy(true);
    try {
      const doc = await PDFDocument.create();
      for (const scan of scans) {
        const enhanced = enhanceScanRgba(scan.rgba, scan.width, scan.height, scan.filter);
        const pngBytes = encodeRgbaToPngBytes(enhanced, scan.width, scan.height);
        const embedded = await doc.embedPng(pngBytes);
        const isLand = scan.width > scan.height;
        const pageW = isLand ? 841.89 : 595.28;
        const pageH = isLand ? 595.28 : 841.89;
        const scale = Math.min((pageW - 36) / scan.width, (pageH - 36) / scan.height);
        const drawW = scan.width * scale;
        const drawH = scan.height * scale;
        const page = doc.addPage([pageW, pageH]);
        page.drawImage(embedded, {
          x: (pageW - drawW) / 2,
          y: (pageH - drawH) / 2,
          width: drawW,
          height: drawH,
        });
        if (scan.rotation !== 0) {
          page.setRotation(degrees(scan.rotation));
        }
      }
      const out = await doc.save({ useObjectStreams: true });
      onExportComplete({
        bytes: out,
        filename: 'openpdf-scanned-document.pdf',
        mimeType: 'application/pdf',
        summary: `${scans.length} scanned page(s)`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Scan export failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const sanitizedPreviewDoc = useMemo(() => sanitizeHtmlForPreview(htmlCode), [htmlCode]);

  const handleExportHtmlPdf = async () => {
    setIsBusy(true);
    try {
      const out = await convertHtmlToPdfBytes(htmlCode, {
        pageSize: htmlPageSize,
        orientation: htmlOrientation,
        marginPt: htmlMarginPt,
        title: 'OpenPDF HTML Export',
      });
      onExportComplete({
        bytes: out,
        filename: 'openpdf-html-document.pdf',
        mimeType: 'application/pdf',
        summary: `${htmlPageSize.toUpperCase()} ${htmlOrientation}`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'HTML to PDF failed.');
    } finally {
      setIsBusy(false);
    }
  };

  // Run text + visual diff when both PDFs are loaded in Compare PDF
  useEffect(() => {
    if (toolSlug !== 'compare-pdf' || !docA || !docB) return;
    let cancelled = false;
    setIsBusy(true);

    (async () => {
      try {
        const summary = await comparePdfDocuments(docA.bytes, docB.bytes);
        if (cancelled) return;
        setComparison(summary);

        if (typeof document !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
          const pdfjs = getPdfJs();
          const tA = pdfjs.getDocument({ data: docA.bytes.slice() });
          const tB = pdfjs.getDocument({ data: docB.bytes.slice() });
          let pA: Awaited<typeof tA.promise> | null = null;
          let pB: Awaited<typeof tB.promise> | null = null;
          try {
            [pA, pB] = await Promise.all([tA.promise, tB.promise]);
            const previews: Array<{ urlA: string; urlB: string; urlDiff: string }> = [];
            const renderRgba = async (
              proxy: Awaited<typeof tA.promise>,
              idx: number,
              wRef?: number,
              hRef?: number,
            ) => {
              if (idx >= proxy.numPages) {
                const w = wRef ?? 240;
                const h = hRef ?? 320;
                const blank = new Uint8ClampedArray(w * h * 4).fill(255);
                return { w, h, rgba: blank, url: rgbaToDataUrl(blank, w, h) };
              }
              const pg = await proxy.getPage(idx + 1);
              try {
                const base = pg.getViewport({ scale: 1 });
                const scale = clampViewportScale(base.width, base.height, 96 / 72);
                const vp = pg.getViewport({ scale });
                const w = wRef ?? Math.max(1, Math.round(vp.width));
                const h = hRef ?? Math.max(1, Math.round(vp.height));
                const c = document.createElement('canvas');
                c.width = w;
                c.height = h;
                try {
                  const ctx = c.getContext('2d')!;
                  ctx.fillStyle = '#ffffff';
                  ctx.fillRect(0, 0, w, h);
                  const fitVp = pg.getViewport({
                    scale: Math.min(w / Math.max(1, base.width), h / Math.max(1, base.height)),
                  });
                  await pg.render({ canvasContext: ctx, viewport: fitVp }).promise;
                  const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
                  const url = c.toDataURL('image/png');
                  return { w, h, rgba, url };
                } finally {
                  c.width = 0;
                  c.height = 0;
                }
              } finally {
                pg.cleanup();
              }
            };

            for (let i = 0; i < summary.maxPages; i++) {
              const rA = await renderRgba(pA, i);
              const rB = await renderRgba(pB, i, rA.w, rA.h);
              const d = diffRgbaBuffers(rA.rgba, rB.rgba, rA.w, rA.h);
              previews.push({
                urlA: rA.url,
                urlB: rB.url,
                urlDiff: rgbaToDataUrl(d.diffRgba, rA.w, rA.h),
              });
            }
            if (!cancelled) setVisualDiffPreviews(previews);
          } finally {
            if (pA) await pA.destroy();
            if (pB) await pB.destroy();
            await tA.destroy();
            await tB.destroy();
          }
        }
      } catch (err) {
        if (!cancelled) onError(err instanceof Error ? err.message : 'Comparison failed.');
      } finally {
        if (!cancelled) setIsBusy(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [docA, docB, onError, toolSlug]);

  const handleExportCompareReport = async () => {
    if (!comparison) return;
    setIsBusy(true);
    try {
      const out = await buildComparisonReportPdf(comparison, {
        labelA: docA?.name ?? 'Original-A.pdf',
        labelB: docB?.name ?? 'Revised-B.pdf',
      });
      onExportComplete({
        bytes: out,
        filename: 'openpdf-comparison-report.pdf',
        mimeType: 'application/pdf',
        summary: `${comparison.overallSimilarityPercent}% similarity • ${comparison.changedPagesCount} changed page(s)`,
      });
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSelectSinglePdf(f);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Empty single-PDF drop card for Compress / Unlock / Rotate / Page Numbers / Watermark */}
      {acceptsSharedSinglePdf && !pdfBytes && (
        <div className="mx-auto max-w-3xl rounded-3xl border-2 border-dashed border-slate-300 bg-white p-6 text-center shadow-xs sm:p-10 dark:border-slate-700 dark:bg-slate-900">
          <h1
            data-testid="hero-tool-heading"
            className="text-xl font-extrabold text-slate-900 sm:text-3xl dark:text-white"
          >
            {meta.name}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
            {meta.description}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid={`${toolSlug}-choose-pdf`}
              disabled={isBusy}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-rose-700"
            >
              <FileUp className="h-4 w-4" />
              <span>Select PDF File</span>
            </button>
            <button
              type="button"
              data-testid={
                toolSlug === 'compress-pdf' ? 'compress-load-sample' : 'standalone-load-sample'
              }
              disabled={isBusy}
              onClick={() => void handleLoadSingleSample()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Sparkles className="h-4 w-4 text-rose-500" />
              <span>Load Sample PDF</span>
            </button>
          </div>
        </div>
      )}

      {/* 1. COMPRESS PDF */}
      {toolSlug === 'compress-pdf' && pdfBytes && (
        <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
                  Compress PDF
                </h1>
                <span
                  data-testid="workspace-page-count"
                  className="inline-flex items-center rounded-xl bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                >
                  {sharedWorkspacePageCount > 0 ? sharedWorkspacePageCount : 2} Pages
                </span>
              </div>
              <p
                data-testid="compress-loaded-filename"
                className="text-xs font-semibold text-slate-500"
              >
                {pdfName} ({formatBytes(pdfBytes.byteLength)})
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Replace PDF</span>
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {(
              [
                {
                  id: 'recommended',
                  title: 'Recommended',
                  desc: 'Balanced crisp visual quality & strong byte savings.',
                },
                {
                  id: 'extreme',
                  title: 'Extreme',
                  desc: 'Maximum compression for email & portal limits.',
                },
                {
                  id: 'lossless',
                  title: 'Lossless',
                  desc: '100% vector quality via PDF object streams.',
                },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`compress-preset-${p.id}`}
                onClick={() => setCompressLevel(p.id)}
                className={`rounded-2xl border p-3.5 text-left transition ${
                  compressLevel === p.id
                    ? 'border-rose-600 bg-rose-50/80 ring-2 ring-rose-500/25 dark:border-rose-400 dark:bg-rose-500/15'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950/50'
                }`}
              >
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">{p.title}</p>
                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{p.desc}</p>
              </button>
            ))}
          </div>

          {compressResult && (
            <div
              data-testid="compression-stats-card"
              className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 text-center dark:border-emerald-800 dark:bg-emerald-950/35"
            >
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">Original</span>
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {formatBytes(compressResult.originalBytes)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">Compressed</span>
                <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                  {formatBytes(compressResult.compressedBytes)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">Saved</span>
                <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                  {compressResult.savedPercent}%
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            data-testid="btn-run-compress"
            data-agent-action="export"
            disabled={isBusy}
            onClick={() => void handleRunCompress()}
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-45"
          >
            <Minimize2 className="h-4 w-4" />
            <span>{isBusy ? 'Compressing Locally…' : 'Compress PDF Now'}</span>
          </button>
        </div>
      )}

      {/* 2. UNLOCK PDF */}
      {toolSlug === 'unlock-pdf' && pdfBytes && (
        <div className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Unlock PDF</h1>
              <p className="text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold"
            >
              Replace
            </button>
          </div>

          {(unlockNeedsPassword || unlockErrorMsg) && (
            <div className="mt-4 space-y-2">
              <label htmlFor="unlock-pwd" className="block text-xs font-bold">
                Document Open Password (decrypted 100% locally)
              </label>
              <div className="flex gap-2">
                <input
                  id="unlock-pwd"
                  data-testid="input-unlock-password"
                  type={showPassword ? 'text' : 'password'}
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="Enter PDF password..."
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base lg:text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {unlockErrorMsg && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800"
            >
              {unlockErrorMsg}
            </p>
          )}

          <button
            type="button"
            data-testid="btn-run-unlock"
            disabled={isBusy}
            onClick={() => void handleRunUnlock()}
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700"
          >
            <LockOpen className="h-4 w-4" />
            <span>Unlock &amp; Export Clean PDF</span>
          </button>
        </div>
      )}

      {/* 3. ROTATE PDF */}
      {toolSlug === 'rotate-pdf' && pdfBytes && (
        <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Rotate PDF</h1>
              <p className="text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold"
            >
              Replace PDF
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {(
              [
                { label: 'All 90° CW', target: 'all', delta: 90 },
                { label: 'All 90° CCW', target: 'all', delta: -90 },
                { label: '180°', target: 'all', delta: 180 },
                { label: 'Portrait Only', target: 'portrait', delta: 90 },
                { label: 'Landscape Only', target: 'landscape', delta: 90 },
                { label: 'Even Pages', target: 'even', delta: 90 },
                { label: 'Odd Pages', target: 'odd', delta: 90 },
              ] as const
            ).map((pill) => {
              const active = rotateTarget === pill.target && rotateDelta === pill.delta;
              return (
                <button
                  key={pill.label}
                  type="button"
                  onClick={() => {
                    setRotateTarget(pill.target);
                    setRotateDelta(pill.delta);
                  }}
                  className={`min-h-[42px] rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    active
                      ? 'border-rose-600 bg-rose-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="btn-export-rotate-pdf"
            disabled={isBusy}
            onClick={() => void handleRunRotateExport()}
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700"
          >
            <RotateCw className="h-4 w-4" />
            <span>Export Rotated PDF</span>
          </button>
        </div>
      )}

      {/* 4. ADD PAGE NUMBERS */}
      {toolSlug === 'page-numbers' && pdfBytes && (
        <div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Add Page Numbers
              </h1>
              <p className="text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold"
            >
              Replace PDF
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                'top-left',
                'top-center',
                'top-right',
                'bottom-left',
                'bottom-center',
                'bottom-right',
              ] as const
            ).map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => setPnPosition(pos)}
                className={`min-h-[42px] rounded-xl border px-2 text-xs font-bold capitalize ${
                  pnPosition === pos
                    ? 'border-rose-600 bg-rose-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {pos.replace('-', ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <select
              value={pnFormat}
              onChange={(e) => setPnFormat(e.target.value as PageNumberFormatStyle)}
              aria-label="Page number format"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="numeric">1, 2, 3</option>
              <option value="page-x">Page 1</option>
              <option value="x-of-n">1 / N</option>
              <option value="page-x-of-n">Page 1 of N</option>
              <option value="roman-lower">i, ii, iii</option>
              <option value="roman-upper">I, II, III</option>
            </select>
            <input
              type="number"
              min={1}
              value={pnStartPage}
              onChange={(e) => setPnStartPage(Math.max(1, Number(e.target.value) || 1))}
              aria-label="Start on page"
              placeholder="Start on page"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="number"
              min={1}
              value={pnStartNumber}
              onChange={(e) => setPnStartNumber(Math.max(1, Number(e.target.value) || 1))}
              aria-label="First number"
              placeholder="First number"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min={8}
              max={32}
              value={pnFontSize}
              onChange={(e) => setPnFontSize(Number(e.target.value) || 11)}
              aria-label="Font size"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="number"
              min={10}
              max={96}
              value={pnMarginPt}
              onChange={(e) => setPnMarginPt(Number(e.target.value) || 24)}
              aria-label="Margin pt"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="color"
              value={pnColor}
              onChange={(e) => setPnColor(e.target.value)}
              aria-label="Number color"
              className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 p-1"
            />
          </div>

          <button
            type="button"
            data-testid="btn-export-page-numbers"
            disabled={isBusy}
            onClick={() => void handleRunPageNumbersExport()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700"
          >
            <Download className="h-4 w-4" />
            <span>Export Numbered PDF</span>
          </button>
        </div>
      )}

      {/* 5. ADD WATERMARK */}
      {toolSlug === 'watermark-pdf' && pdfBytes && (
        <div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Add Watermark
              </h1>
              <p className="text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-[40px] rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold"
            >
              Replace PDF
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setWmKind('text')}
              className={`min-h-[40px] rounded-lg text-xs font-bold ${
                wmKind === 'text' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
              }`}
            >
              Text Watermark
            </button>
            <button
              type="button"
              onClick={() => setWmKind('image')}
              className={`min-h-[40px] rounded-lg text-xs font-bold ${
                wmKind === 'image' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
              }`}
            >
              Image / Logo
            </button>
          </div>

          {wmKind === 'text' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={wmText}
                onChange={(e) => setWmText(e.target.value)}
                placeholder="CONFIDENTIAL"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-bold sm:col-span-2 dark:border-slate-700 dark:bg-slate-800"
              />
              <input
                type="color"
                value={wmColor}
                onChange={(e) => setWmColor(e.target.value)}
                aria-label="Watermark color"
                className="h-11 w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 p-1"
              />
            </div>
          ) : (
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-semibold">
              <Upload className="h-4 w-4 text-rose-600" />
              <span>{wmLogoBytes ? 'Replace Uploaded Logo' : 'Upload PNG or JPG Logo'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setWmLogoBytes(new Uint8Array(await f.arrayBuffer()));
                }}
                className="sr-only"
              />
            </label>
          )}

          <div className="flex flex-wrap gap-2">
            {(
              [
                'diagonal',
                'tile',
                'center',
                'top-left',
                'top-center',
                'top-right',
                'bottom-left',
                'bottom-center',
                'bottom-right',
              ] as const
            ).map((pl) => (
              <button
                key={pl}
                type="button"
                onClick={() => setWmPlacement(pl)}
                className={`min-h-[38px] rounded-xl border px-3 text-xs font-bold capitalize ${
                  wmPlacement === pl
                    ? 'border-rose-600 bg-rose-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {pl === 'tile' ? 'Tiled Mosaic Repeat' : pl.replace('-', ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <span className="block text-[11px] font-semibold">
                Opacity ({Math.round(wmOpacity * 100)}%)
              </span>
              <input
                type="range"
                min={8}
                max={95}
                value={Math.round(wmOpacity * 100)}
                onChange={(e) => setWmOpacity(Number(e.target.value) / 100)}
                className="w-full accent-rose-600"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold">Angle ({wmAngle}°)</span>
              <input
                type="range"
                min={-90}
                max={90}
                value={wmAngle}
                onChange={(e) => setWmAngle(Number(e.target.value))}
                className="w-full accent-rose-600"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold">Size ({wmFontSize} pt)</span>
              <input
                type="range"
                min={16}
                max={96}
                value={wmFontSize}
                onChange={(e) => setWmFontSize(Number(e.target.value))}
                className="w-full accent-rose-600"
              />
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-export-watermark-pdf"
            disabled={isBusy}
            onClick={() => void handleRunWatermarkExport()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white hover:bg-rose-700"
          >
            <Download className="h-4 w-4" />
            <span>Export Watermarked PDF</span>
          </button>
        </div>
      )}

      {/* 6. PDF SCANNER */}
      {toolSlug === 'pdf-scanner' && (
        <div className="space-y-4">
          <input
            ref={scanFileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void addScanFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
              PDF Scanner from Camera
            </h1>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm dark:text-slate-400">
              {meta.description}
            </p>

            <div className="mt-4 flex flex-wrap gap-2.5">
              {!cameraOpen ? (
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-700 sm:text-sm"
                >
                  <Camera className="h-4 w-4" />
                  <span>Open Live Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-xs font-bold text-white"
                >
                  <VideoOff className="h-4 w-4" />
                  <span>Close Camera</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => scanFileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <FileUp className="h-4 w-4 text-rose-600" />
                <span>Take Photo / Upload</span>
              </button>

              <button
                type="button"
                data-testid="btn-scan-load-sample"
                onClick={handleLoadSampleScan}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Sparkles className="h-4 w-4 text-rose-500" />
                <span>Load Sample Document Photo</span>
              </button>
            </div>

            {cameraError && (
              <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
                {cameraError}
              </p>
            )}

            {cameraOpen && (
              <div className="mt-4 space-y-3 rounded-2xl bg-slate-950 p-3">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="mx-auto max-h-80 w-full rounded-xl object-contain"
                />
                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'environment' ? 'user' : 'environment';
                      setFacingMode(next);
                      void startCamera(next);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 text-xs font-semibold text-white"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Flip</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const video = videoRef.current;
                      if (!video || video.videoWidth === 0) return;
                      const w = Math.min(900, video.videoWidth);
                      const h = Math.round((video.videoHeight / video.videoWidth) * w);
                      const c = document.createElement('canvas');
                      c.width = w;
                      c.height = h;
                      try {
                        const ctx = c.getContext('2d')!;
                        ctx.drawImage(video, 0, 0, w, h);
                        const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
                        const filter: ScanFilterMode = 'magic-color';
                        setScans((prev) => [
                          ...prev,
                          {
                            id: `cam_${Date.now()}`,
                            name: `Scan-${prev.length + 1}.png`,
                            width: w,
                            height: h,
                            rgba,
                            filter,
                            rotation: 0,
                            previewUrl: renderEnhancedPreview(rgba, w, h, filter),
                          },
                        ]);
                      } finally {
                        c.width = 0;
                        c.height = 0;
                      }
                    }}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-rose-600 px-6 text-sm font-extrabold text-white"
                  >
                    <Camera className="h-4 w-4" />
                    <span>Shutter</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {scans.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {scans.map((scan, idx) => (
                  <article
                    key={scan.id}
                    data-testid="scan-card"
                    className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                      <span className="text-xs font-bold">Scan #{idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setScans((prev) => {
                              const copy = [...prev];
                              [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                              return copy;
                            })
                          }
                          aria-label="Move scan up"
                          className="rounded p-1 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === scans.length - 1}
                          onClick={() =>
                            setScans((prev) => {
                              const copy = [...prev];
                              [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                              return copy;
                            })
                          }
                          aria-label="Move scan down"
                          className="rounded p-1 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setScans((prev) =>
                              prev.map((s) =>
                                s.id === scan.id
                                  ? { ...s, rotation: ((s.rotation + 90) % 360) as RotationAngle }
                                  : s,
                              ),
                            )
                          }
                          aria-label="Rotate scan"
                          className="rounded p-1"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setScans((prev) => prev.filter((s) => s.id !== scan.id))
                          }
                          aria-label="Delete scan"
                          className="rounded p-1 text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex aspect-[3/4] items-center justify-center bg-slate-100 p-3 dark:bg-slate-950">
                      <img
                        src={scan.previewUrl}
                        alt={`Scan ${idx + 1}`}
                        style={{ transform: `rotate(${scan.rotation}deg)` }}
                        className="max-h-full max-w-full rounded object-contain shadow"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1 border-t border-slate-100 p-2.5 dark:border-slate-800">
                      {(
                        [
                          { id: 'magic-color', label: 'Magic Color' },
                          { id: 'bw-document', label: 'B&W Doc' },
                          { id: 'grayscale', label: 'Grayscale' },
                          { id: 'original', label: 'Original' },
                        ] as const
                      ).map((flt) => (
                        <button
                          key={flt.id}
                          type="button"
                          data-testid={`scan-filter-${flt.id}`}
                          onClick={() =>
                            setScans((prev) =>
                              prev.map((s) =>
                                s.id === scan.id
                                  ? {
                                      ...s,
                                      filter: flt.id,
                                      previewUrl: renderEnhancedPreview(
                                        s.rgba,
                                        s.width,
                                        s.height,
                                        flt.id,
                                      ),
                                    }
                                  : s,
                              ),
                            )
                          }
                          className={`min-h-[38px] rounded-lg px-2 text-[11px] font-bold ${
                            scan.filter === flt.id
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {flt.label}
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </div>

              <button
                type="button"
                data-testid="btn-export-scanned-pdf"
                disabled={isBusy}
                onClick={() => void handleExportScans()}
                className="hidden min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white lg:flex"
              >
                <Download className="h-4 w-4" />
                <span>Export Scanned PDF ({scans.length})</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 7. HTML TO PDF */}
      {toolSlug === 'html-to-pdf' && (
        <div className="space-y-4">
          <input
            ref={htmlFileInputRef}
            type="file"
            accept=".html,.htm,text/html"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setHtmlCode(await f.text());
              e.target.value = '';
            }}
            className="sr-only"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white">
                Convert HTML to Multi-Page PDF
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {(['invoice', 'resume', 'report'] as const).map((tplKey) => (
                  <button
                    key={tplKey}
                    type="button"
                    data-testid={`html-template-${tplKey}`}
                    onClick={() => setHtmlCode(HTML_TEMPLATES[tplKey].html)}
                    className="min-h-[38px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
                  >
                    {HTML_TEMPLATES[tplKey].label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => htmlFileInputRef.current?.click()}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Upload .html</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={htmlPageSize}
                onChange={(e) => setHtmlPageSize(e.target.value as 'a4' | 'letter')}
                aria-label="HTML PDF page size"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
              <select
                value={htmlOrientation}
                onChange={(e) => setHtmlOrientation(e.target.value as 'portrait' | 'landscape')}
                aria-label="HTML PDF orientation"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
              <select
                value={htmlMarginPt}
                onChange={(e) => setHtmlMarginPt(Number(e.target.value))}
                aria-label="HTML PDF margins"
                className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <option value={28}>Compact</option>
                <option value={44}>Standard</option>
                <option value={64}>Wide</option>
              </select>

              <button
                type="button"
                data-testid="btn-export-html-pdf"
                disabled={isBusy}
                onClick={() => void handleExportHtmlPdf()}
                className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700 lg:inline-flex"
              >
                <Download className="h-4 w-4" />
                <span>Convert HTML to PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1 lg:hidden dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setHtmlMobileTab('code')}
              className={`min-h-[40px] rounded-lg text-xs font-bold ${
                htmlMobileTab === 'code' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : ''
              }`}
            >
              HTML Code
            </button>
            <button
              type="button"
              onClick={() => setHtmlMobileTab('preview')}
              className={`min-h-[40px] rounded-lg text-xs font-bold ${
                htmlMobileTab === 'preview' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : ''
              }`}
            >
              Preview
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className={htmlMobileTab === 'preview' ? 'max-lg:hidden' : ''}>
              <label htmlFor="html-source-editor" className="mb-1.5 flex items-center gap-1.5 text-xs font-bold">
                <Code2 className="h-3.5 w-3.5" />
                <span>HTML Source</span>
              </label>
              <textarea
                id="html-source-editor"
                value={htmlCode}
                onChange={(e) => setHtmlCode(e.target.value)}
                rows={15}
                className="w-full rounded-2xl border border-slate-200 bg-slate-950 p-4 font-mono text-base lg:text-xs leading-relaxed text-slate-100 dark:border-slate-800"
              />
            </div>

            <div className={htmlMobileTab === 'code' ? 'max-lg:hidden' : ''}>
              <span className="mb-1.5 block text-xs font-bold">Sandboxed Live Preview</span>
              <iframe
                title="Sandboxed HTML Preview"
                sandbox=""
                srcDoc={sanitizedPreviewDoc}
                className="h-[370px] w-full rounded-2xl border border-slate-200 bg-white dark:border-slate-800"
              />
            </div>
          </div>
        </div>
      )}

      {/* 8. COMPARE PDF */}
      {toolSlug === 'compare-pdf' && (
        <div className="space-y-4">
          <input
            ref={compareInputARef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setDocA({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
              e.target.value = '';
            }}
            className="sr-only"
          />
          <input
            ref={compareInputBRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setDocB({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
              e.target.value = '';
            }}
            className="sr-only"
          />

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white">
                  Compare Two PDF Documents
                </h1>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                  {meta.description}
                </p>
              </div>
              <button
                type="button"
                data-testid="btn-compare-load-sample"
                disabled={isBusy}
                onClick={async () => {
                  const { fileA, fileB, bytesA, bytesB } = await generateSampleComparePair();
                  setDocA({ name: fileA.name, bytes: bytesA });
                  setDocB({ name: fileB.name, bytes: bytesB });
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-bold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Sparkles className="h-4 w-4 text-rose-500" />
                <span>Load Sample Original &amp; Revised PDFs</span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => compareInputARef.current?.click()}
                className="flex min-h-24 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center dark:border-slate-700 dark:bg-slate-950/50"
              >
                <span className="text-xs font-extrabold">Original PDF A</span>
                <span className="mt-1 truncate max-w-full text-xs text-slate-500">
                  {docA ? `${docA.name} (${formatBytes(docA.bytes.byteLength)})` : 'Tap to choose Original PDF'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => compareInputBRef.current?.click()}
                className="flex min-h-24 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center dark:border-slate-700 dark:bg-slate-950/50"
              >
                <span className="text-xs font-extrabold">Revised PDF B</span>
                <span className="mt-1 truncate max-w-full text-xs text-slate-500">
                  {docB ? `${docB.name} (${formatBytes(docB.bytes.byteLength)})` : 'Tap to choose Revised PDF'}
                </span>
              </button>
            </div>
          </div>

          {comparison && (
            <div data-testid="compare-results-panel" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-900">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{comparison.overallSimilarityPercent}% Similar</span>
                  </span>
                  <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-900">
                    {comparison.changedPagesCount} of {comparison.maxPages} page(s) changed
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setCompareTab('visual')}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-bold ${
                        compareTab === 'visual' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
                      }`}
                    >
                      Visual Pixel Diff
                    </button>
                    <button
                      type="button"
                      data-testid="compare-mode-text"
                      onClick={() => setCompareTab('text')}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-bold ${
                        compareTab === 'text' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
                      }`}
                    >
                      Text Diff
                    </button>
                  </div>

                  <button
                    type="button"
                    data-testid="btn-export-comparison-report"
                    onClick={() => void handleExportCompareReport()}
                    className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white lg:inline-flex"
                  >
                    <GitCompare className="h-4 w-4" />
                    <span>Export Comparison Report PDF</span>
                  </button>
                </div>
              </div>

              {comparison.pages.map((pg, idx) => {
                const vis = visualDiffPreviews[idx];
                return (
                  <div
                    key={pg.pageNumber}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-bold">Page {pg.pageNumber}</h3>
                      <span className="text-xs text-slate-500">
                        {pg.similarityPercent}% text similarity
                      </span>
                    </div>

                    {compareTab === 'visual' && vis ? (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {[
                          { title: 'Original (A)', src: vis.urlA },
                          { title: 'Revised (B)', src: vis.urlB },
                          { title: 'Magenta Diff Map', src: vis.urlDiff },
                        ].map((col) => (
                          <div
                            key={col.title}
                            className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-950"
                          >
                            <span className="mb-1.5 block text-[11px] font-bold">{col.title}</span>
                            <img
                              src={col.src}
                              alt={`${col.title} page ${pg.pageNumber}`}
                              className="mx-auto max-h-72 rounded object-contain"
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
                        {pg.lineDiffs.map((line, lIdx) => (
                          <div
                            key={`${pg.pageNumber}_${lIdx}`}
                            className={`rounded px-2 py-1 ${
                              line.type === 'added'
                                ? 'bg-emerald-100 text-emerald-950 dark:bg-emerald-500/20 dark:text-emerald-200'
                                : line.type === 'removed'
                                  ? 'bg-rose-100 text-rose-950 line-through dark:bg-rose-500/20 dark:text-rose-200'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                            {line.value}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sticky Mobile Action Dock (< lg) */}
      {((acceptsSharedSinglePdf && pdfBytes) ||
        (toolSlug === 'pdf-scanner' && scans.length > 0) ||
        toolSlug === 'html-to-pdf' ||
        (toolSlug === 'compare-pdf' && comparison)) && (
        <div
          data-testid="standalone-mobile-dock"
          className="safe-dock fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/90 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex max-w-2xl items-center">
            <button
              type="button"
              data-testid="btn-mobile-standalone-export"
              data-agent-action="export"
              disabled={isBusy}
              onClick={() => {
                if (toolSlug === 'compress-pdf') void handleRunCompress();
                else if (toolSlug === 'unlock-pdf') void handleRunUnlock();
                else if (toolSlug === 'rotate-pdf') void handleRunRotateExport();
                else if (toolSlug === 'page-numbers') void handleRunPageNumbersExport();
                else if (toolSlug === 'watermark-pdf') void handleRunWatermarkExport();
                else if (toolSlug === 'pdf-scanner') void handleExportScans();
                else if (toolSlug === 'html-to-pdf') void handleExportHtmlPdf();
                else if (toolSlug === 'compare-pdf') void handleExportCompareReport();
              }}
              className="studio-mobile-dock-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-2 text-xs font-extrabold whitespace-nowrap text-white shadow-sm hover:bg-rose-700 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>
                {toolSlug === 'compress-pdf'
                  ? 'Compress PDF'
                  : toolSlug === 'unlock-pdf'
                    ? 'Unlock PDF'
                    : toolSlug === 'rotate-pdf'
                      ? 'Export Rotated PDF'
                      : toolSlug === 'page-numbers'
                        ? 'Export Numbered PDF'
                        : toolSlug === 'watermark-pdf'
                          ? 'Export Watermarked PDF'
                          : toolSlug === 'pdf-scanner'
                            ? `Export Scanned PDF (${scans.length})`
                            : toolSlug === 'html-to-pdf'
                              ? 'Convert HTML to PDF'
                              : 'Export Comparison Report'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
