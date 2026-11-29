import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Code2,
  Crop,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  GitCompare,
  Hash,
  LockOpen,
  Minimize2,
  PenTool,
  RefreshCw,
  RotateCw,
  Sparkles,
  Stamp,
  Trash2,
  VideoOff,
} from 'lucide-react';
import { formatBytes } from '../lib/fileShare';
import { decodeImageFrames, detectFileFormat } from '../lib/imageCodecs';
import { sanitizeOutputStem } from '../lib/pageRanges';
import {
  UnlockPdfError,
  clampViewportScale,
  compressPdfBytes,
  encodeRgbaToPngBytes,
  findTextRedactionMatches,
  redactPdfBytes,
  unlockPdfBytes,
  type CompressPdfResult,
  type PdfCompressionLevel,
  type RedactionRegion,
} from '../lib/pdfCompressUnlockRedact';
import {
  cropPdfBytes,
  rotatePdfBytes,
  stampPageNumbers,
  stampWatermark,
  type PageNumberFormatStyle,
  type PageNumberPosition,
  type RotateTargetFilter,
  type WatermarkPlacement,
} from '../lib/pdfCropRotateStamp';
import { applyAnnotationsToPdf, applySignaturesToPdf } from '../lib/pdfEditAndSign';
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
import { encodeRgbaToPng } from '../lib/pngCodec';
import { generateSampleFiles } from '../lib/sampleFiles';
import type { RotationAngle } from '../types/studio';

export type StandaloneToolSlug =
  | 'compress-pdf'
  | 'unlock-pdf'
  | 'pdf-scanner'
  | 'html-to-pdf'
  | 'compare-pdf'
  | 'rotate-pdf'
  | 'page-numbers'
  | 'watermark-pdf'
  | 'crop-pdf'
  | 'edit-pdf'
  | 'sign-pdf'
  | 'redact-pdf';

export interface SharedPdfHandoff {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface CompletedToolExport {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  summary: string;
}

interface StandaloneToolsWorkspaceProps {
  toolSlug: StandaloneToolSlug;
  initialPdf: SharedPdfHandoff | null;
  onSyncSharedPdf: (file: File) => Promise<void>;
  onExportComplete: (file: CompletedToolExport) => void;
  onError: (message: string) => void;
}

interface ScanItem {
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
  </table>
  <h3>Total Due: $3,550.00 AUD</h3>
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
    <li>Reduced PDF rasterization memory footprint with bounded canvas viewports.</li>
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
  <p><strong>Version 3.4</strong> &bull; Public Specification</p>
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

const TOOL_COPY: Record<StandaloneToolSlug, { title: string; subtitle: string }> = {
  'compress-pdf': {
    title: 'Compress PDF',
    subtitle: 'Reduce file size locally while preserving crisp text and layout.',
  },
  'unlock-pdf': {
    title: 'Unlock PDF',
    subtitle: 'Remove owner restrictions or decrypt password-protected PDFs locally.',
  },
  'pdf-scanner': {
    title: 'PDF Scanner',
    subtitle: 'Capture pages with your camera and enhance clarity in one click.',
  },
  'html-to-pdf': {
    title: 'HTML to PDF',
    subtitle: 'Render clean HTML markup into paginated vector PDFs.',
  },
  'compare-pdf': {
    title: 'Compare PDF',
    subtitle: 'Inspect visual pixel differences and line-by-line text changes.',
  },
  'rotate-pdf': {
    title: 'Rotate PDF',
    subtitle: 'Rotate all, portrait, landscape, odd, or even pages losslessly.',
  },
  'page-numbers': {
    title: 'Add Page Numbers',
    subtitle: 'Insert clean header or footer page numbers with optional cover-page skip.',
  },
  'watermark-pdf': {
    title: 'Add Watermark',
    subtitle: 'Stamp translucent diagonal, centered, or tiled text watermarks.',
  },
  'crop-pdf': {
    title: 'Crop PDF',
    subtitle: 'Trim whitespace margins cleanly across all, odd, or even pages.',
  },
  'edit-pdf': {
    title: 'Edit PDF',
    subtitle: 'Place clean text annotations and callouts onto any page.',
  },
  'sign-pdf': {
    title: 'Sign PDF',
    subtitle: 'Create a styled signature stamp and apply it to one or all pages.',
  },
  'redact-pdf': {
    title: 'Redact PDF',
    subtitle: 'Search and permanently destroy sensitive text and PII with metadata scrubbing.',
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
  const chunk = 0x8000;
  for (let i = 0; i < pngBytes.length; i += chunk) {
    bin += String.fromCharCode(...pngBytes.subarray(i, Math.min(i + chunk, pngBytes.length)));
  }
  return `data:image/png;base64,${btoa(bin)}`;
}

async function renderPdfPageBitmap(pdfBytes: Uint8Array, pageIndex: number, scale = 1.1) {
  const pdfjs = getPdfJs();
  const doc = await pdfjs.getDocument({ data: pdfBytes.slice() }).promise;
  try {
    const page = await doc.getPage(Math.min(doc.numPages, Math.max(1, pageIndex + 1)));
    const rawVp = page.getViewport({ scale: 1 });
    const safeScale = clampViewportScale(rawVp.width, rawVp.height, scale);
    const vp = page.getViewport({ scale: safeScale });
    const w = Math.max(1, Math.round(vp.width));
    const h = Math.max(1, Math.round(vp.height));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
    const dataUrl = canvas.toDataURL('image/png');
    canvas.width = 0;
    canvas.height = 0;
    return { width: w, height: h, rgba, dataUrl, pageCount: doc.numPages };
  } finally {
    await doc.destroy();
  }
}

async function createSamplePdfWithPii(): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 1; i <= 3; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`OpenPDF Architecture Brief — Page ${i}`, { x: 48, y: 780, size: 18 });
    page.drawText('Email: contact@openpdf.example', { x: 48, y: 740, size: 12 });
    page.drawText('SSN: 123-45-6789', { x: 48, y: 718, size: 12 });
    page.drawText('Status: VERIFICATION READY', { x: 48, y: 696, size: 12 });
  }
  const bytes = await doc.save();
  return new File([bytes.slice()], '01-Architecture-Brief.pdf', { type: 'application/pdf' });
}

async function createSampleComparisonPair() {
  const bytesA = await convertHtmlToPdfBytes(
    '<h1>Agreement v1</h1><p>Payment terms: Net 30 days</p><p>Clause 4: Standard warranty.</p>',
    { pageSize: 'a4' },
  );
  const bytesB = await convertHtmlToPdfBytes(
    '<h1>Agreement v2</h1><p>Payment terms: Net 15 days</p><p>Clause 4: Extended 24-month warranty.</p>',
    { pageSize: 'a4' },
  );
  return {
    nameA: 'Contract-v1-Original.pdf',
    bytesA,
    nameB: 'Contract-v2-Revised.pdf',
    bytesB,
  };
}

export function StandaloneToolsWorkspace({
  toolSlug,
  initialPdf,
  onSyncSharedPdf,
  onExportComplete,
  onError,
}: StandaloneToolsWorkspaceProps) {
  const copy = TOOL_COPY[toolSlug];
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const scanFileInputRef = useRef<HTMLInputElement | null>(null);
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputARef = useRef<HTMLInputElement | null>(null);
  const compareInputBRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [isBusy, setIsBusy] = useState(false);

  const usesSinglePdf =
    toolSlug !== 'pdf-scanner' && toolSlug !== 'html-to-pdf' && toolSlug !== 'compare-pdf';

  const [pdfName, setPdfName] = useState<string>(
    usesSinglePdf && initialPdf ? initialPdf.name : '',
  );
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(
    usesSinglePdf && initialPdf ? initialPdf.bytes : null,
  );
  const [handedOffId, setHandedOffId] = useState<string | null>(
    usesSinglePdf && initialPdf ? initialPdf.id : null,
  );
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (usesSinglePdf && initialPdf && (!pdfBytes || initialPdf.id !== handedOffId)) {
      setPdfName(initialPdf.name);
      setPdfBytes(initialPdf.bytes);
      setHandedOffId(initialPdf.id);
      setCompressResult(null);
      setUnlockNeedsPassword(false);
      setUnlockErrorMsg(null);
    }
  }, [handedOffId, initialPdf, pdfBytes, usesSinglePdf]);

  useEffect(() => {
    let cancelled = false;
    if (
      !pdfBytes ||
      (toolSlug !== 'crop-pdf' &&
        toolSlug !== 'edit-pdf' &&
        toolSlug !== 'sign-pdf' &&
        toolSlug !== 'redact-pdf')
    ) {
      setPagePreviewUrl(null);
      return;
    }
    renderPdfPageBitmap(pdfBytes, 0, 1.0)
      .then((res) => {
        if (!cancelled) setPagePreviewUrl(res.dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, toolSlug]);

  const [compressPreset, setCompressPreset] = useState<PdfCompressionLevel>(() => {
    if (typeof window !== 'undefined') {
      const lvl = new URLSearchParams(window.location.search).get('level')?.toLowerCase();
      if (lvl === 'extreme' || lvl === 'recommended' || lvl === 'lossless') return lvl;
    }
    return 'recommended';
  });
  const [compressResult, setCompressResult] = useState<CompressPdfResult | null>(null);

  const [unlockPassword, setUnlockPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockNeedsPassword, setUnlockNeedsPassword] = useState(false);
  const [unlockErrorMsg, setUnlockErrorMsg] = useState<string | null>(null);

  const [scans, setScans] = useState<ScanItem[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [htmlCode, setHtmlCode] = useState<string>(HTML_TEMPLATES.invoice.html);
  const [htmlMobileTab, setHtmlMobileTab] = useState<'code' | 'preview'>('code');
  const [htmlPageSize, setHtmlPageSize] = useState<'a4' | 'letter'>('a4');
  const [htmlOrientation, setHtmlOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [htmlMarginPt, setHtmlMarginPt] = useState<number>(44);

  const [docA, setDocA] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [docB, setDocB] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [comparison, setComparison] = useState<
    (PdfComparisonSummary & {
      visualCards: Array<{
        pageNumber: number;
        similarityPercent: number;
        urlA: string;
        urlB: string;
        diffUrl: string;
      }>;
    }) | null
  >(null);
  const [compareTab, setCompareTab] = useState<'visual' | 'text'>('visual');

  const [rotateTarget, setRotateTarget] = useState<RotateTargetFilter>('all');
  const [rotateDelta, setRotateDelta] = useState<90 | 180 | 270>(90);
  const [numPos, setNumPos] = useState<PageNumberPosition>('bottom-center');
  const [numFormat, setNumFormat] = useState<PageNumberFormatStyle>('page-x-of-n');
  const [numStartPage, setNumStartPage] = useState<number>(1);
  const [wmText, setWmText] = useState<string>('CONFIDENTIAL');
  const [wmPlacement, setWmPlacement] = useState<WatermarkPlacement>('diagonal');
  const [cropMarginPt, setCropMarginPt] = useState<number>(24);
  const [editNoteText, setEditNoteText] = useState<string>('Approved');
  const [signerName, setSignerName] = useState<string>('Alex Morgan');
  const [signAllPages, setSignAllPages] = useState<boolean>(false);
  const [redactSearch, setRedactSearch] = useState<string>(() =>
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('search') ?? ''
      : '',
  );
  const [redactMatches, setRedactMatches] = useState<RedactionRegion[]>([]);

  const stopCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera, toolSlug]);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera unavailable in this browser. Upload a photo or try sample.');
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
        setCameraError('Camera permission denied. Upload a photo or load a sample scan.');
      }
    },
    [stopCamera],
  );

  const handleSelectSinglePdf = useCallback(
    async (file: File) => {
      setIsBusy(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        setPdfName(file.name);
        setPdfBytes(bytes);
        setCompressResult(null);
        setUnlockErrorMsg(null);
        setRedactMatches([]);

        if (toolSlug === 'unlock-pdf') {
          try {
            const unlocked = await unlockPdfBytes(bytes, '');
            setUnlockNeedsPassword(false);
            const stem = sanitizeOutputStem(file.name, 'document');
            onExportComplete({
              bytes: unlocked.bytes,
              filename: `${stem}-unlocked.pdf`,
              mimeType: 'application/pdf',
              summary: `Unlocked (${unlocked.pageCount} pages)`,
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
    },
    [onExportComplete, onSyncSharedPdf, toolSlug],
  );

  const handleLoadSingleSample = useCallback(async () => {
    setIsBusy(true);
    try {
      const sample = await createSamplePdfWithPii();
      await handleSelectSinglePdf(sample);
    } finally {
      setIsBusy(false);
    }
  }, [handleSelectSinglePdf]);

  const addScanFiles = useCallback(
    async (files: FileList | File[]) => {
      setIsBusy(true);
      try {
        const nextItems: ScanItem[] = [];
        for (const file of Array.from(files)) {
          const rawBytes = new Uint8Array(await file.arrayBuffer());
          const detected = detectFileFormat(rawBytes, file.name, file.type);
          if (!detected || detected === 'pdf') continue;
          const frames = await decodeImageFrames(rawBytes, file.name, detected);
          for (const frame of frames) {
            const fetched = await fetch(frame.thumbnailUrl);
            const bmp = await createImageBitmap(await fetched.blob());
            const scale = Math.min(1, 900 / Math.max(bmp.width, bmp.height, 1));
            const w = Math.max(1, Math.round(bmp.width * scale));
            const h = Math.max(1, Math.round(bmp.height * scale));
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const ctx = c.getContext('2d')!;
            ctx.drawImage(bmp, 0, 0, w, h);
            const rgba = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);
            c.width = 0;
            c.height = 0;
            bmp.close();
            const filter: ScanFilterMode = 'magic-color';
            const enhanced = enhanceScanRgba(rgba, w, h, filter);
            nextItems.push({
              id: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              name: file.name,
              width: w,
              height: h,
              rgba,
              filter,
              rotation: 0,
              previewUrl: rgbaToDataUrl(enhanced, w, h),
            });
          }
        }
        setScans((prev) => [...prev, ...nextItems]);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Could not decode scan photo.');
      } finally {
        setIsBusy(false);
      }
    },
    [onError],
  );

  const handleLoadSampleScan = useCallback(async () => {
    const allSamples = await generateSampleFiles();
    const imgSample =
      allSamples.find((f) => !f.name.toLowerCase().endsWith('.pdf')) ??
      new File(
        [encodeRgbaToPng(180, 240, new Uint8Array(180 * 240 * 4).fill(235)).slice()],
        'sample-scan.png',
        { type: 'image/png' },
      );
    await addScanFiles([imgSample]);
  }, [addScanFiles]);

  const handleLoadSampleComparison = useCallback(async () => {
    setIsBusy(true);
    try {
      const pair = await createSampleComparisonPair();
      setDocA({ name: pair.nameA, bytes: pair.bytesA });
      setDocB({ name: pair.nameB, bytes: pair.bytesB });
    } finally {
      setIsBusy(false);
    }
  }, []);

  const autoSampleRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sampleFlag = new URLSearchParams(window.location.search).get('sample')?.toLowerCase();
    if (sampleFlag !== '1' && sampleFlag !== 'true' && sampleFlag !== 'yes') return;
    if (autoSampleRef.current === toolSlug) return;
    autoSampleRef.current = toolSlug;

    if (usesSinglePdf && !pdfBytes) {
      void handleLoadSingleSample();
    } else if (toolSlug === 'pdf-scanner' && scans.length === 0) {
      void handleLoadSampleScan();
    } else if (toolSlug === 'compare-pdf' && !docA && !docB) {
      void handleLoadSampleComparison();
    }
  }, [
    docA,
    docB,
    handleLoadSampleComparison,
    handleLoadSampleScan,
    handleLoadSingleSample,
    pdfBytes,
    scans.length,
    toolSlug,
    usesSinglePdf,
  ]);

  useEffect(() => {
    if (toolSlug !== 'compare-pdf' || !docA || !docB) return;
    let cancelled = false;
    setIsBusy(true);
    (async () => {
      try {
        const cmp = await comparePdfDocuments(docA.bytes, docB.bytes);
        const visualCards = [];
        for (const pg of cmp.pages) {
          const idx = pg.pageNumber - 1;
          const renderA = await renderPdfPageBitmap(docA.bytes, idx, 0.9);
          const renderB = await renderPdfPageBitmap(docB.bytes, idx, 0.9);
          const w = Math.min(renderA.width, renderB.width);
          const h = Math.min(renderA.height, renderB.height);
          let diffUrl = renderB.dataUrl;
          if (renderA.width === renderB.width && renderA.height === renderB.height) {
            const diff = diffRgbaBuffers(renderA.rgba, renderB.rgba, w, h);
            diffUrl = rgbaToDataUrl(diff.diffRgba, w, h);
          }
          visualCards.push({
            pageNumber: pg.pageNumber,
            similarityPercent: pg.similarityPercent,
            urlA: renderA.dataUrl,
            urlB: renderB.dataUrl,
            diffUrl,
          });
        }
        if (!cancelled) {
          setComparison({ ...cmp, visualCards });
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

  const handleRunCompress = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const res = await compressPdfBytes(pdfBytes, { level: compressPreset });
      setCompressResult(res);
      const stem = sanitizeOutputStem(pdfName, 'document');
      const savedPct = Math.max(
        0,
        Math.round(((res.originalBytes - res.compressedBytes) / Math.max(1, res.originalBytes)) * 1000) / 10,
      );
      onExportComplete({
        bytes: res.bytes,
        filename: `${stem}-compressed.pdf`,
        mimeType: 'application/pdf',
        summary: `${formatBytes(res.originalBytes)} → ${formatBytes(res.compressedBytes)} (${savedPct}% saved)`,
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
      const stem = sanitizeOutputStem(pdfName, 'document');
      onExportComplete({
        bytes: res.bytes,
        filename: `${stem}-unlocked.pdf`,
        mimeType: 'application/pdf',
        summary: `Decrypted ${res.pageCount} page(s)`,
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

  const handleExportScans = async () => {
    if (scans.length === 0) return;
    setIsBusy(true);
    try {
      const doc = await PDFDocument.create();
      for (const scan of scans) {
        const enhanced = enhanceScanRgba(scan.rgba, scan.width, scan.height, scan.filter);
        const pngBytes = encodeRgbaToPngBytes(enhanced, scan.width, scan.height);
        const embedded = await doc.embedPng(pngBytes);
        const page = doc.addPage([scan.width, scan.height]);
        page.drawImage(embedded, { x: 0, y: 0, width: scan.width, height: scan.height });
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

  const handleExportCompareReport = async () => {
    if (!comparison) return;
    setIsBusy(true);
    try {
      const reportBytes = await buildComparisonReportPdf(comparison, {
        labelA: docA?.name ?? 'Original-A.pdf',
        labelB: docB?.name ?? 'Revised-B.pdf',
      });
      onExportComplete({
        bytes: reportBytes,
        filename: 'openpdf-comparison-report.pdf',
        mimeType: 'application/pdf',
        summary: `${comparison.changedPagesCount} changed page(s)`,
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunSecondaryPdfTool = async () => {
    if (!pdfBytes) return;
    setIsBusy(true);
    try {
      const stem = sanitizeOutputStem(pdfName, 'document');
      if (toolSlug === 'rotate-pdf') {
        const out = await rotatePdfBytes(pdfBytes, { target: rotateTarget, delta: rotateDelta });
        onExportComplete({
          bytes: out,
          filename: `${stem}-rotated.pdf`,
          mimeType: 'application/pdf',
          summary: `Rotated ${rotateDelta}° (${rotateTarget})`,
        });
      } else if (toolSlug === 'page-numbers') {
        const out = await stampPageNumbers(pdfBytes, {
          position: numPos,
          format: numFormat,
          startPage: numStartPage,
        });
        onExportComplete({
          bytes: out,
          filename: `${stem}-numbered.pdf`,
          mimeType: 'application/pdf',
          summary: `Numbered (${numPos})`,
        });
      } else if (toolSlug === 'watermark-pdf') {
        const out = await stampWatermark(pdfBytes, {
          text: wmText || 'CONFIDENTIAL',
          placement: wmPlacement,
          opacity: 0.24,
        });
        onExportComplete({
          bytes: out,
          filename: `${stem}-watermarked.pdf`,
          mimeType: 'application/pdf',
          summary: `Watermark (${wmPlacement})`,
        });
      } else if (toolSlug === 'crop-pdf') {
        const out = await cropPdfBytes(pdfBytes, {
          top: cropMarginPt,
          right: cropMarginPt,
          bottom: cropMarginPt,
          left: cropMarginPt,
          unit: 'pt',
        });
        onExportComplete({
          bytes: out,
          filename: `${stem}-cropped.pdf`,
          mimeType: 'application/pdf',
          summary: `Cropped ${cropMarginPt}pt margins`,
        });
      } else if (toolSlug === 'edit-pdf') {
        const out = await applyAnnotationsToPdf(pdfBytes, [
          {
            kind: 'text',
            pageIndex: 0,
            x: 0.1,
            y: 0.12,
            text: editNoteText || 'Approved',
            fontSize: 16,
            color: '#0f172a',
          },
        ]);
        onExportComplete({
          bytes: out,
          filename: `${stem}-edited.pdf`,
          mimeType: 'application/pdf',
          summary: 'Annotation applied',
        });
      } else if (toolSlug === 'sign-pdf') {
        const sigPng = encodeRgbaToPng(120, 40, new Uint8Array(120 * 40 * 4).fill(30));
        const out = await applySignaturesToPdf(pdfBytes, [
          {
            pageIndex: 0,
            applyToAllPages: signAllPages,
            x: 0.56,
            y: 0.8,
            width: 0.32,
            height: 0.09,
            imageBytes: sigPng,
            signerName: signerName || 'Alex Morgan',
          },
        ]);
        onExportComplete({
          bytes: out,
          filename: `${stem}-signed.pdf`,
          mimeType: 'application/pdf',
          summary: 'Signed locally',
        });
      } else if (toolSlug === 'redact-pdf') {
        let regions = redactMatches;
        if (redactSearch.trim() && regions.length === 0) {
          const found = await findTextRedactionMatches(pdfBytes, redactSearch.trim());
          regions = found;
          setRedactMatches(found);
        }
        if (regions.length === 0) {
          regions = [{ pageIndex: 0, x: 0.08, y: 0.25, width: 0.6, height: 0.08 }];
        }
        const out = await redactPdfBytes(pdfBytes, regions);
        onExportComplete({
          bytes: out,
          filename: `${stem}-redacted.pdf`,
          mimeType: 'application/pdf',
          summary: `Permanently redacted (${regions.length} region(s))`,
        });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'PDF operation failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const scanPiiPreset = async (pattern: string) => {
    if (!pdfBytes) return;
    const found = await findTextRedactionMatches(pdfBytes, pattern, { useRegex: true });
    setRedactMatches((prev) => [...prev, ...found]);
  };

  return (
    <div
      data-testid={`specialized-workspace-${toolSlug}`}
      className="workspace-scroll-clearance space-y-6 pt-1 sm:pt-3"
    >
      {usesSinglePdf && (
        <input
          ref={pdfInputRef}
          data-testid="specialized-file-input"
          data-agent-input="file"
          type="file"
          accept=".pdf,application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleSelectSinglePdf(f);
            e.target.value = '';
          }}
          className="hidden"
        />
      )}

      {/* 1. COMPRESS PDF */}
      {toolSlug === 'compress-pdf' && (
        <div className="mx-auto max-w-2xl">
          <div className="rounded-2xl border border-slate-200/75 bg-white/95 p-6 shadow-xs sm:p-8 dark:border-slate-800/85 dark:bg-slate-900/85">
            <h1 data-testid="hero-tool-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              {copy.title}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>

            {!pdfBytes ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/60 p-6 text-center sm:p-8 dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Drop a PDF or choose a file from your device
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    data-testid="compress-choose-pdf"
                    disabled={isBusy}
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                  >
                    <FileUp className="h-4 w-4" />
                    <span>Select PDF</span>
                  </button>
                  <button
                    type="button"
                    data-testid="compress-load-sample"
                    data-agent-action="load-sample"
                    disabled={isBusy}
                    onClick={() => void handleLoadSingleSample()}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/85 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                    <span>Try Sample</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <div className="min-w-0">
                    <p data-testid="compress-loaded-filename" className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {pdfName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatBytes(pdfBytes.byteLength)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => pdfInputRef.current?.click()}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200/85 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    <span>Change</span>
                  </button>
                </div>

                <select
                  data-testid="compress-level-select"
                  aria-label="Compression level"
                  value={compressPreset}
                  onChange={(e) => setCompressPreset(e.target.value as PdfCompressionLevel)}
                  className="sr-only"
                >
                  <option value="recommended">Recommended</option>
                  <option value="extreme">Extreme</option>
                  <option value="lossless">Lossless</option>
                </select>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(
                    [
                      { id: 'recommended', title: 'Recommended', desc: 'Crisp quality, smaller size.' },
                      { id: 'extreme', title: 'Extreme', desc: 'Smallest possible file size.' },
                      { id: 'lossless', title: 'Lossless', desc: 'Object-stream compaction.' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-testid={`compress-preset-${p.id}`}
                      onClick={() => setCompressPreset(p.id)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        compressPreset === p.id
                          ? 'border-slate-900 bg-slate-900/[0.03] ring-1 ring-slate-900/20 dark:border-white dark:bg-white/[0.06] dark:ring-white/20'
                          : 'border-slate-200/75 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40 dark:hover:border-slate-700'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{p.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-slate-500 dark:text-slate-400">{p.desc}</p>
                    </button>
                  ))}
                </div>

                {compressResult ? (
                  <div data-testid="compression-stats-card" className="grid grid-cols-3 gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 p-3.5 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30">
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Original</span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">{formatBytes(compressResult.originalBytes)}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Compressed</span>
                      <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">{formatBytes(compressResult.compressedBytes)}</span>
                    </div>
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Saved</span>
                      <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                        {Math.max(0, Math.round(((compressResult.originalBytes - compressResult.compressedBytes) / Math.max(1, compressResult.originalBytes)) * 1000) / 10)}%
                      </span>
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  data-testid="btn-run-compress"
                  data-agent-action="export"
                  disabled={isBusy}
                  onClick={() => void handleRunCompress()}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-45 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                >
                  <Minimize2 className="h-4 w-4" />
                  <span>{isBusy ? 'Compressing…' : 'Compress PDF'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. UNLOCK PDF */}
      {toolSlug === 'unlock-pdf' && (
        <div className="mx-auto max-w-xl">
          <div className="rounded-2xl border border-slate-200/75 bg-white/95 p-6 shadow-xs sm:p-8 dark:border-slate-800/85 dark:bg-slate-900/85">
            <h1 data-testid="hero-tool-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
              {copy.title}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>

            {!pdfBytes ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/60 p-6 text-center sm:p-8 dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  Select a restricted or password-protected PDF
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button type="button" data-testid="unlock-choose-pdf" disabled={isBusy} onClick={() => pdfInputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                    <FileUp className="h-4 w-4" />
                    <span>Select PDF</span>
                  </button>
                  <button type="button" data-testid="unlock-load-sample" data-agent-action="load-sample" disabled={isBusy} onClick={() => void handleLoadSingleSample()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/85 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                    <span>Try Sample</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{pdfName}</span>
                  <button type="button" onClick={() => pdfInputRef.current?.click()} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200/85 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    Change
                  </button>
                </div>

                {(unlockNeedsPassword || unlockErrorMsg) && (
                  <div className="space-y-2">
                    <label htmlFor="unlock-pwd" className="block text-xs font-medium text-slate-600 dark:text-slate-300">Document password</label>
                    <div className="flex gap-2">
                      <input id="unlock-pwd" data-testid="input-unlock-password" type={showPassword ? 'text' : 'password'} value={unlockPassword} onChange={(e) => setUnlockPassword(e.target.value)} placeholder="Enter PDF password…" className="min-h-10 flex-1 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-base text-slate-900 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-white" />
                      <button type="button" data-testid="btn-toggle-password-visibility" onClick={() => setShowPassword((s) => !s)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200/90 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                )}

                {unlockErrorMsg ? (
                  <p role="alert" data-testid="unlock-error-msg" className="rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                    {unlockErrorMsg}
                  </p>
                ) : null}

                <button type="button" data-testid="btn-run-unlock" data-agent-action="export" disabled={isBusy} onClick={() => void handleRunUnlock()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-45 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                  <LockOpen className="h-4 w-4" />
                  <span>{isBusy ? 'Unlocking…' : 'Unlock PDF'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. PDF SCANNER */}
      {toolSlug === 'pdf-scanner' && (
        <div className="mx-auto max-w-4xl space-y-5">
          <input ref={scanFileInputRef} data-testid="specialized-file-input" data-agent-input="file" type="file" accept="image/*" capture="environment" multiple onChange={(e) => { if (e.target.files?.length) void addScanFiles(e.target.files); e.target.value = ''; }} className="hidden" />
          <div className="rounded-2xl border border-slate-200/75 bg-white/95 p-6 shadow-xs sm:p-7 dark:border-slate-800/85 dark:bg-slate-900/85">
            <h1 data-testid="hero-tool-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">{copy.title}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {!cameraOpen ? (
                <button type="button" data-testid="btn-open-camera" onClick={() => void startCamera(facingMode)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 sm:text-sm dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                  <Camera className="h-4 w-4" />
                  <span>Open Camera</span>
                </button>
              ) : (
                <button type="button" onClick={stopCamera} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-800 px-4 py-2 text-xs font-medium text-white sm:text-sm">
                  <VideoOff className="h-4 w-4" />
                  <span>Close Camera</span>
                </button>
              )}
              <button type="button" data-testid="btn-scan-upload-photo" onClick={() => scanFileInputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/85 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                <FileUp className="h-4 w-4" />
                <span>Upload Photo</span>
              </button>
              <button type="button" data-testid="btn-scan-load-sample" data-agent-action="load-sample" disabled={isBusy} onClick={() => void handleLoadSampleScan()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/85 bg-slate-50/80 px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 sm:text-sm dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800">
                <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                <span>Try Sample</span>
              </button>
            </div>
            {cameraError ? <p className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/80 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">{cameraError}</p> : null}
            {cameraOpen ? (
              <div className="mt-4 space-y-3 rounded-2xl bg-slate-950 p-3">
                <video ref={videoRef} playsInline muted className="mx-auto max-h-80 w-full rounded-xl object-contain" />
                <div className="flex items-center justify-center gap-3">
                  <button type="button" onClick={() => { const next = facingMode === 'environment' ? 'user' : 'environment'; setFacingMode(next); void startCamera(next); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-white">
                    <RefreshCw className="h-4 w-4" />
                    <span>Flip</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {scans.length > 0 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {scans.map((scan, idx) => (
                  <article key={scan.id} data-testid="scan-card" className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/75 bg-white/95 shadow-xs dark:border-slate-800/85 dark:bg-slate-900/85">
                    <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5 dark:border-slate-800">
                      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Page {idx + 1}</span>
                      <div className="flex items-center gap-1">
                        <button type="button" disabled={idx === 0} aria-label="Move scan earlier" onClick={() => setScans((prev) => { const arr = [...prev]; [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]]; return arr; })} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" disabled={idx === scans.length - 1} aria-label="Move scan later" onClick={() => setScans((prev) => { const arr = [...prev]; [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]]; return arr; })} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Rotate scan 90 degrees" onClick={() => setScans((prev) => prev.map((s) => s.id === scan.id ? { ...s, rotation: ((s.rotation + 90) % 360) as RotationAngle } : s))} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><RotateCw className="h-3.5 w-3.5" /></button>
                        <button type="button" aria-label="Delete scan" onClick={() => setScans((prev) => prev.filter((s) => s.id !== scan.id))} className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </div>
                    <div className="flex aspect-[3/4] items-center justify-center bg-slate-50 p-3 dark:bg-slate-950/70">
                      <img src={scan.previewUrl} alt={`Scan ${idx + 1}`} style={{ transform: `rotate(${scan.rotation}deg)` }} className="max-h-full max-w-full rounded object-contain shadow-xs" />
                    </div>
                    <div className="grid grid-cols-2 gap-1 border-t border-slate-100 p-2.5 dark:border-slate-800">
                      {([
                        { id: 'magic-color', label: 'Magic Color' },
                        { id: 'bw-document', label: 'B&W Doc' },
                        { id: 'grayscale', label: 'Grayscale' },
                        { id: 'original', label: 'Original' },
                      ] as const).map((flt) => (
                        <button key={flt.id} type="button" data-testid={`scan-filter-${flt.id}`} onClick={() => setScans((prev) => prev.map((s) => { if (s.id !== scan.id) return s; const enhanced = enhanceScanRgba(s.rgba, s.width, s.height, flt.id); return { ...s, filter: flt.id, previewUrl: rgbaToDataUrl(enhanced, s.width, s.height) }; }))} className={`min-h-8 rounded-lg px-2 py-1 text-[11px] font-medium transition ${scan.filter === flt.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950' : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-slate-800 dark:text-slate-300'}`}>
                          {flt.label}
                        </button>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
              <button type="button" data-testid="btn-export-scanned-pdf" data-agent-action="export" disabled={isBusy} onClick={() => void handleExportScans()} className="hidden min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 lg:flex dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                <Download className="h-4 w-4" />
                <span>Export Scanned PDF ({scans.length} Page{scans.length === 1 ? '' : 's'})</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. HTML TO PDF */}
      {toolSlug === 'html-to-pdf' && (
        <div className="space-y-4">
          <input ref={htmlFileInputRef} data-testid="specialized-file-input" data-agent-input="file" type="file" accept=".html,.htm,text/html" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setHtmlCode(await f.text()); e.target.value = ''; }} className="hidden" />
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/75 bg-white/95 p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800/85 dark:bg-slate-900/85">
            <div>
              <h1 data-testid="hero-tool-heading" className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-white">{copy.title}</h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {(['invoice', 'resume', 'report'] as const).map((tplKey) => (
                  <button key={tplKey} type="button" data-testid={`html-template-${tplKey}`} onClick={() => setHtmlCode(HTML_TEMPLATES[tplKey].html)} className="inline-flex min-h-8 items-center rounded-lg border border-slate-200/80 bg-slate-50/80 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800">
                    {HTML_TEMPLATES[tplKey].label}
                  </button>
                ))}
                <button type="button" onClick={() => htmlFileInputRef.current?.click()} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Upload .html</span>
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={htmlPageSize} onChange={(e) => setHtmlPageSize(e.target.value as 'a4' | 'letter')} aria-label="HTML PDF page size" className="min-h-10 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200">
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
              <select value={htmlOrientation} onChange={(e) => setHtmlOrientation(e.target.value as 'portrait' | 'landscape')} aria-label="HTML PDF orientation" className="min-h-10 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200">
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
              <select value={htmlMarginPt} onChange={(e) => setHtmlMarginPt(Number(e.target.value))} aria-label="HTML PDF margins" className="min-h-10 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-800/80 dark:text-slate-200">
                <option value={28}>Compact</option>
                <option value={44}>Standard</option>
                <option value={64}>Wide</option>
              </select>
              <button type="button" data-testid="btn-export-html-pdf" data-agent-action="export" disabled={isBusy} onClick={() => void handleExportHtmlPdf()} className="hidden min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 lg:inline-flex dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                <Download className="h-3.5 w-3.5" />
                <span>Export PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200/75 bg-slate-100/80 p-1 lg:hidden dark:border-slate-800 dark:bg-slate-900/80">
            <button type="button" data-testid="html-tab-code" onClick={() => setHtmlMobileTab('code')} className={`min-h-9 rounded-lg text-xs font-medium transition ${htmlMobileTab === 'code' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>HTML Source</button>
            <button type="button" data-testid="html-tab-preview" onClick={() => setHtmlMobileTab('preview')} className={`min-h-9 rounded-lg text-xs font-medium transition ${htmlMobileTab === 'preview' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>Preview</button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className={htmlMobileTab === 'preview' ? 'max-lg:hidden' : ''}>
              <label htmlFor="html-source-editor" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400"><Code2 className="h-3.5 w-3.5" /><span>HTML</span></label>
              <textarea id="html-source-editor" data-testid="textarea-html-source" value={htmlCode} onChange={(e) => setHtmlCode(e.target.value)} rows={16} className="w-full rounded-2xl border border-slate-200/80 bg-[#0d121f] p-4 font-mono text-xs leading-relaxed text-slate-100 focus:border-slate-500 focus:outline-none dark:border-slate-800" />
            </div>
            <div className={htmlMobileTab === 'code' ? 'max-lg:hidden' : ''}>
              <span className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400">Preview</span>
              <iframe title="Sandboxed HTML Preview" data-testid="html-preview-iframe" sandbox="" srcDoc={sanitizedPreviewDoc} className="h-[388px] w-full rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800" />
            </div>
          </div>
        </div>
      )}

      {/* 5. COMPARE PDF */}
      {toolSlug === 'compare-pdf' && (
        <div className="space-y-5">
          <input ref={compareInputARef} data-testid="specialized-file-input" data-agent-input="file" type="file" accept=".pdf,application/pdf" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setDocA({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); e.target.value = ''; }} className="hidden" />
          <input ref={compareInputBRef} data-testid="specialized-secondary-file-input" data-agent-input="file-secondary" type="file" accept=".pdf,application/pdf" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setDocB({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); e.target.value = ''; }} className="hidden" />

          <div className="rounded-2xl border border-slate-200/75 bg-white/95 p-6 shadow-xs sm:p-7 dark:border-slate-800/85 dark:bg-slate-900/85">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 data-testid="hero-tool-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">{copy.title}</h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>
              </div>
              <button type="button" data-testid="btn-compare-load-sample" data-agent-action="load-sample" disabled={isBusy} onClick={() => void handleLoadSampleComparison()} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200/85 bg-slate-50/80 px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800">
                <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                <span>Load Sample Pair</span>
              </button>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button type="button" data-testid="compare-dropzone-a" onClick={() => compareInputARef.current?.click()} className="flex min-h-24 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200/90 bg-slate-50/60 p-4 text-center transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">Original PDF (A)</span>
                <span className="mt-1 max-w-full truncate text-xs text-slate-500 dark:text-slate-400">{docA ? `${docA.name} · ${formatBytes(docA.bytes.byteLength)}` : 'Choose file'}</span>
              </button>
              <button type="button" data-testid="compare-dropzone-b" onClick={() => compareInputBRef.current?.click()} className="flex min-h-24 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200/90 bg-slate-50/60 p-4 text-center transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/40">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">Revised PDF (B)</span>
                <span className="mt-1 max-w-full truncate text-xs text-slate-500 dark:text-slate-400">{docB ? `${docB.name} · ${formatBytes(docB.bytes.byteLength)}` : 'Choose file'}</span>
              </button>
            </div>
          </div>

          {comparison ? (
            <div data-testid="compare-results-panel" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/75 bg-white/95 p-4 shadow-xs dark:border-slate-800/85 dark:bg-slate-900/85">
                <div className="flex flex-wrap items-center gap-2">
                  <span data-testid="compare-similarity-badge" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{comparison.visualCards[0]?.similarityPercent ?? 100}% Match</span>
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {comparison.changedPagesCount} of {comparison.maxPages} page(s) changed
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl border border-slate-200/75 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-800/80">
                    <button type="button" data-testid="compare-mode-visual" onClick={() => setCompareTab('visual')} className={`min-h-8 rounded-lg px-3 text-xs font-medium transition ${compareTab === 'visual' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>Visual Diff</button>
                    <button type="button" data-testid="compare-mode-text" onClick={() => setCompareTab('text')} className={`min-h-8 rounded-lg px-3 text-xs font-medium transition ${compareTab === 'text' ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'}`}>Text Diff</button>
                  </div>
                  <button type="button" data-testid="btn-export-comparison-report" data-agent-action="export" onClick={() => void handleExportCompareReport()} className="hidden min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-800 lg:inline-flex dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                    <GitCompare className="h-3.5 w-3.5" />
                    <span>Export Report</span>
                  </button>
                </div>
              </div>

              {comparison.visualCards.map((card, cIdx) => {
                const textPage = comparison.pages[cIdx];
                return (
                  <div key={card.pageNumber} className="rounded-2xl border border-slate-200/75 bg-white/95 p-4 shadow-xs sm:p-5 dark:border-slate-800/85 dark:bg-slate-900/85">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Page {card.pageNumber}</h3>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{card.similarityPercent}% visual match</span>
                    </div>
                    {compareTab === 'visual' ? (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        {[{ title: 'Original (A)', src: card.urlA }, { title: 'Revised (B)', src: card.urlB }, { title: 'Differences', src: card.diffUrl }].map((col) => (
                          <div key={col.title} className="rounded-xl border border-slate-200/75 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                            <span className="mb-1.5 block text-[11px] font-medium text-slate-500 dark:text-slate-400">{col.title}</span>
                            <img src={col.src} alt={`${col.title} page ${card.pageNumber}`} className="mx-auto max-h-72 rounded object-contain" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="space-y-1 rounded-xl border border-slate-200/75 bg-slate-50/70 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950/60">
                        {textPage?.lineDiffs.map((line, lIdx) => (
                          <div key={`${card.pageNumber}_${lIdx}`} className={`rounded px-2 py-1 ${line.type === 'added' ? 'bg-emerald-500/12 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200' : line.type === 'removed' ? 'bg-rose-500/12 text-rose-900 line-through dark:bg-rose-400/15 dark:text-rose-200' : 'text-slate-600 dark:text-slate-400'}`}>
                            {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}{line.value}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      )}

      {/* 6. SECONDARY SINGLE-PDF TOOLS */}
      {(toolSlug === 'rotate-pdf' ||
        toolSlug === 'page-numbers' ||
        toolSlug === 'watermark-pdf' ||
        toolSlug === 'crop-pdf' ||
        toolSlug === 'edit-pdf' ||
        toolSlug === 'sign-pdf' ||
        toolSlug === 'redact-pdf') && (
        <div className="mx-auto max-w-3xl">
          <div className="rounded-2xl border border-slate-200/75 bg-white/95 p-6 shadow-xs sm:p-8 dark:border-slate-800/85 dark:bg-slate-900/85">
            <h1 data-testid="hero-tool-heading" className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white">{copy.title}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{copy.subtitle}</p>

            {!pdfBytes ? (
              <div className="mt-6 rounded-2xl border border-dashed border-slate-200/90 bg-slate-50/60 p-6 text-center sm:p-8 dark:border-slate-800 dark:bg-slate-950/40">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Select a PDF document to get started</p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                  <button type="button" disabled={isBusy} onClick={() => pdfInputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                    <FileUp className="h-4 w-4" />
                    <span>Select PDF</span>
                  </button>
                  <button type="button" data-testid="visual-load-sample" data-agent-action="load-sample" disabled={isBusy} onClick={() => void handleLoadSingleSample()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200/85 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">
                    <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                    <span>Try Sample</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-5">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/75 bg-slate-50/70 px-4 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                  <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{pdfName}</span>
                  <button type="button" onClick={() => pdfInputRef.current?.click()} className="inline-flex min-h-9 items-center rounded-lg border border-slate-200/85 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Change</button>
                </div>

                {pagePreviewUrl ? (
                  <div data-testid="visual-page-stage" className="relative flex justify-center rounded-xl border border-slate-200/75 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                    <img src={pagePreviewUrl} alt="PDF page preview" className="max-h-72 rounded object-contain shadow-xs" />
                    {toolSlug === 'sign-pdf' && (
                      <div data-testid="signature-placement-box" className="pointer-events-none absolute right-8 bottom-8 rounded-lg border border-indigo-500 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow">{signerName}</div>
                    )}
                    {toolSlug === 'redact-pdf' && redactMatches.length > 0 && (
                      <div data-testid="redaction-box" className="pointer-events-none absolute top-10 left-10 rounded bg-black px-2 py-0.5 text-[10px] font-semibold text-white">{redactMatches.length} match(es) queued</div>
                    )}
                  </div>
                ) : null}

                {toolSlug === 'rotate-pdf' && (
                  <div className="grid grid-cols-2 gap-3">
                    <select value={rotateDelta} onChange={(e) => setRotateDelta(Number(e.target.value) as 90 | 180 | 270)} aria-label="Rotation angle" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                      <option value={90}>90° Clockwise</option>
                      <option value={180}>180°</option>
                      <option value={270}>90° Counter-Clockwise</option>
                    </select>
                    <select value={rotateTarget} onChange={(e) => setRotateTarget(e.target.value as RotateTargetFilter)} aria-label="Target pages" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                      <option value="all">All Pages</option>
                      <option value="portrait">Portrait Only</option>
                      <option value="landscape">Landscape Only</option>
                      <option value="odd">Odd Pages</option>
                      <option value="even">Even Pages</option>
                    </select>
                  </div>
                )}

                {toolSlug === 'page-numbers' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select value={numPos} onChange={(e) => setNumPos(e.target.value as PageNumberPosition)} aria-label="Position" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                      <option value="bottom-center">Bottom Center</option>
                      <option value="bottom-right">Bottom Right</option>
                      <option value="top-right">Top Right</option>
                    </select>
                    <select value={numFormat} onChange={(e) => setNumFormat(e.target.value as PageNumberFormatStyle)} aria-label="Format" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                      <option value="page-x-of-n">Page 1 of N</option>
                      <option value="numeric">1, 2, 3</option>
                      <option value="roman-lower">i, ii, iii</option>
                    </select>
                    <input type="number" min={1} value={numStartPage} onChange={(e) => setNumStartPage(Math.max(1, Number(e.target.value)))} aria-label="Start page" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" />
                  </div>
                )}

                {toolSlug === 'watermark-pdf' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input type="text" value={wmText} onChange={(e) => setWmText(e.target.value)} aria-label="Watermark text" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                    <select value={wmPlacement} onChange={(e) => setWmPlacement(e.target.value as WatermarkPlacement)} aria-label="Watermark placement" className="min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                      <option value="diagonal">Diagonal</option>
                      <option value="center">Center</option>
                      <option value="tile">Tiled Mosaic</option>
                    </select>
                  </div>
                )}

                {toolSlug === 'crop-pdf' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Margin trim (points)</label>
                    <input type="number" min={0} max={140} value={cropMarginPt} onChange={(e) => setCropMarginPt(Math.max(0, Number(e.target.value)))} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                  </div>
                )}

                {toolSlug === 'edit-pdf' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">Text annotation</label>
                    <input type="text" value={editNoteText} onChange={(e) => setEditNoteText(e.target.value)} className="mt-1 min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                  </div>
                )}

                {toolSlug === 'sign-pdf' && (
                  <div className="space-y-3">
                    <input type="text" value={signerName} onChange={(e) => setSignerName(e.target.value)} aria-label="Signer name" className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <input type="checkbox" checked={signAllPages} onChange={(e) => setSignAllPages(e.target.checked)} />
                      <span>Apply signature to all pages</span>
                    </label>
                  </div>
                )}

                {toolSlug === 'redact-pdf' && (
                  <div className="space-y-3">
                    <input type="text" data-testid="redact-search-input" value={redactSearch} onChange={(e) => setRedactSearch(e.target.value)} placeholder="Search text or regex to redact…" className="min-h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm dark:border-slate-700 dark:bg-slate-900" />
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" data-testid="btn-pii-email" onClick={() => void scanPiiPreset('[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}')} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Scan Emails</button>
                      <button type="button" data-testid="btn-pii-ssn" onClick={() => void scanPiiPreset('\\b\\d{3}-\\d{2}-\\d{4}\\b')} className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">Scan SSNs</button>
                    </div>
                  </div>
                )}

                <button type="button" data-testid={`btn-export-${toolSlug}`} data-agent-action="export" disabled={isBusy} onClick={() => void handleRunSecondaryPdfTool()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-45 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100">
                  {toolSlug === 'rotate-pdf' && <RotateCw className="h-4 w-4" />}
                  {toolSlug === 'page-numbers' && <Hash className="h-4 w-4" />}
                  {toolSlug === 'watermark-pdf' && <Stamp className="h-4 w-4" />}
                  {toolSlug === 'crop-pdf' && <Crop className="h-4 w-4" />}
                  {toolSlug === 'edit-pdf' && <Edit3 className="h-4 w-4" />}
                  {toolSlug === 'sign-pdf' && <PenTool className="h-4 w-4" />}
                  {toolSlug === 'redact-pdf' && <EyeOff className="h-4 w-4" />}
                  <span>{isBusy ? 'Processing…' : `Export ${copy.title}`}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {((toolSlug === 'pdf-scanner' && scans.length > 0) ||
        toolSlug === 'html-to-pdf' ||
        (toolSlug === 'compare-pdf' && comparison)) && (
        <div
          data-testid="standalone-mobile-dock"
          className="safe-dock fixed inset-x-0 bottom-0 z-20 flex items-center justify-center border-t border-slate-200/70 bg-white/90 backdrop-blur-xl lg:hidden dark:border-slate-800/70 dark:bg-[#0b0f19]/90"
        >
          <button
            type="button"
            data-testid="btn-mobile-standalone-export"
            data-agent-action="export"
            disabled={isBusy}
            onClick={() => {
              if (toolSlug === 'pdf-scanner') void handleExportScans();
              else if (toolSlug === 'html-to-pdf') void handleExportHtmlPdf();
              else if (toolSlug === 'compare-pdf') void handleExportCompareReport();
            }}
            className="inline-flex min-h-11 w-full max-w-2xl items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-45 sm:text-sm dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span>
              {toolSlug === 'pdf-scanner'
                ? `Export Scanned PDF (${scans.length})`
                : toolSlug === 'html-to-pdf'
                  ? 'Export PDF'
                  : 'Export Comparison Report'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
