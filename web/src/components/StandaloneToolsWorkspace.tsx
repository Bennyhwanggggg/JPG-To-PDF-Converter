import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  Code2,
  Columns2,
  Download,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  GitCompare,
  KeyRound,
  Layers,
  Loader2,
  LockOpen,
  Minimize2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  VideoOff,
} from 'lucide-react';
import { formatBytes } from '../lib/fileShare';
import { CorruptDocumentError, UnsupportedFormatError } from '../lib/errors';
import { decodeImageFrames, detectFileFormat } from '../lib/imageCodecs';
import { getToolMeta } from '../lib/openpdfCatalog';
import { sanitizeOutputStem } from '../lib/pageRanges';
import { parseUrlDeepLinkParams } from '../lib/urlDeepLinks';
import {
  hasPdfMagicHeader,
  readBlobBytes,
  validateOpenablePdfFile,
} from '../lib/pdfEngine';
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
  toRomanNumeral,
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
  createSampleLockedPdfFile,
  generateSampleComparePair,
  generateSampleScanPhoto,
  generateSingleSamplePdfFile,
} from '../lib/sampleFiles';
import type { RotationAngle } from '../types/studio';
import type { SharedPdfHandoff } from './VisualCanvasWorkspace';

export type { SharedPdfHandoff };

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

const FORBIDDEN_PREVIEW_TAGS =
  'script,iframe,frame,frameset,object,embed,applet,base,meta,link,noscript,portal,template,audio,video,source,track';

const URL_BEARING_ATTRS = new Set([
  'href',
  'src',
  'xlink:href',
  'action',
  'formaction',
  'poster',
  'background',
  'data',
]);

function sanitizeCssRulesForPreview(css: string): string {
  return css
    .replace(/@import\b[^;]*;?/gi, '')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/url\s*\(\s*(['"]?)\s*(?!data:image\/)[^)]*\1\s*\)/gi, 'none');
}

export function sanitizeHtmlForPreview(rawHtml: string): string {
  let bodyMarkup = '';
  let extraStyles = '';

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml ?? '', 'text/html');
    doc.querySelectorAll(FORBIDDEN_PREVIEW_TAGS).forEach((el) => el.remove());

    doc.querySelectorAll('style').forEach((styleEl) => {
      extraStyles += `\n${sanitizeCssRulesForPreview(styleEl.textContent ?? '')}`;
      styleEl.remove();
    });

    const allElements = doc.body ? Array.from(doc.body.querySelectorAll('*')) : [];
    for (const el of allElements) {
      for (const attr of Array.from(el.attributes)) {
        const attrName = attr.name.toLowerCase();
        if (attrName.startsWith('on') || attrName === 'srcdoc') {
          el.removeAttribute(attr.name);
          continue;
        }
        if (attrName === 'style') {
          el.setAttribute('style', sanitizeCssRulesForPreview(attr.value));
          continue;
        }
        if (URL_BEARING_ATTRS.has(attrName)) {
          const compact = attr.value.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
          if (
            compact.startsWith('javascript:') ||
            compact.startsWith('vbscript:') ||
            compact.startsWith('data:text/') ||
            compact.startsWith('data:application/')
          ) {
            el.setAttribute(attr.name, '#');
            continue;
          }
          if (
            (attrName === 'src' || attrName === 'poster' || attrName === 'background' || attrName === 'data') &&
            !compact.startsWith('data:image/')
          ) {
            el.removeAttribute(attr.name);
          }
        }
      }
    }
    bodyMarkup = doc.body?.innerHTML ?? '';
  } else {
    bodyMarkup = (rawHtml ?? '')
      .replace(/<script\b[\s\S]*?(?:<\/script>|$)/gi, '')
      .replace(/<(iframe|frame|frameset|object|embed|applet|meta|link|base)\b[^>]*>/gi, '')
      .replace(/[\s/]+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src|action)\s*=\s*(["']?)\s*(?:javascript|vbscript|data:text\/html)[^"'\s>]*\2/gi, '$1="#"');
  }

  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"><style>
    :root { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; line-height: 1.55; }
    body { margin: 20px; background: #fff; color: #0f172a; overflow-wrap: anywhere; }
    table { width: 100%; border-collapse: collapse; margin: 10px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; font-size: 13px; }
    th { background: #f1f5f9; }
    ${extraStyles}
  </style></head><body>${bodyMarkup}</body></html>`;
}

function clampFiniteInt(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(val)));
}

function clampFiniteNumber(val: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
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

function formatPreviewPageNumber(
  num: number,
  total: number,
  format: PageNumberFormatStyle,
): string {
  switch (format) {
    case 'numeric':
      return `${num}`;
    case 'page-x':
      return `Page ${num}`;
    case 'x-of-n':
      return `${num} / ${total}`;
    case 'page-x-of-n':
      return `Page ${num} of ${total}`;
    case 'roman-lower':
      return toRomanNumeral(num, false);
    case 'roman-upper':
      return toRomanNumeral(num, true);
  }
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
  const scanGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const htmlFileInputRef = useRef<HTMLInputElement | null>(null);
  const compareInputARef = useRef<HTMLInputElement | null>(null);
  const compareInputBRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const busyRef = useRef<boolean>(false);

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
  const [loadedPdfPageCount, setLoadedPdfPageCount] = useState<number>(1);

  // 1. COMPRESS (with 1-click live preset caching!)
  const [compressLevel, setCompressLevel] = useState<PdfCompressionLevel>(() => {
    if (typeof window !== 'undefined') {
      const lvl = (new URLSearchParams(window.location.search).get('level') ?? '').toLowerCase();
      if (lvl === 'extreme' || lvl === 'recommended' || lvl === 'lossless') return lvl;
    }
    return 'recommended';
  });
  const [presetCache, setPresetCache] = useState<
    Partial<Record<PdfCompressionLevel, CompressPdfResult>>
  >({});
  const [isPreviewingPreset, setIsPreviewingPreset] = useState(false);

  // 2. UNLOCK
  const [unlockPassword, setUnlockPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [unlockNeedsPassword, setUnlockNeedsPassword] = useState(false);
  const [unlockErrorMsg, setUnlockErrorMsg] = useState<string | null>(null);
  const [unlockStatusKind, setUnlockStatusKind] = useState<
    'idle' | 'inspecting' | 'already-unlocked' | 'owner-stripped' | 'password-decrypted'
  >('idle');
  const [unlockedCleanBytes, setUnlockedCleanBytes] = useState<Uint8Array | null>(null);
  const [unlockedPageCount, setUnlockedPageCount] = useState<number>(0);
  const [isSampleLockedPdf, setIsSampleLockedPdf] = useState(false);

  // 3. ROTATE / PAGE NUMBERS / WATERMARK
  const [rotateTarget, setRotateTarget] = useState<RotateTargetFilter>(() =>
    typeof window !== 'undefined'
      ? (parseUrlDeepLinkParams(window.location.search).rotationTarget ?? 'all')
      : 'all',
  );
  const [rotateDelta, setRotateDelta] = useState<90 | -90 | 180 | 0>(() => {
    if (typeof window === 'undefined') return 90;
    const angle = parseUrlDeepLinkParams(window.location.search).angle;
    if (angle === 270 || angle === -90) return -90;
    if (angle === 90 || angle === 180) return angle;
    return 90;
  });

  const [pnPosition, setPnPosition] = useState<PageNumberPosition>(() =>
    typeof window !== 'undefined'
      ? (parseUrlDeepLinkParams(window.location.search).pageNumberPosition ?? 'bottom-center')
      : 'bottom-center',
  );
  const [pnFormat, setPnFormat] = useState<PageNumberFormatStyle>(() =>
    typeof window !== 'undefined'
      ? (parseUrlDeepLinkParams(window.location.search).pageNumberFormat ?? 'page-x-of-n')
      : 'page-x-of-n',
  );
  const [pnStartPage, setPnStartPage] = useState(1);
  const [pnStartNumber, setPnStartNumber] = useState(1);
  const [pnFontSize, setPnFontSize] = useState(11);
  const [pnMarginPt, setPnMarginPt] = useState(24);
  const [pnColor, setPnColor] = useState('#1e293b');

  const [wmKind, setWmKind] = useState<'text' | 'image'>('text');
  const [wmText, setWmText] = useState(() =>
    typeof window !== 'undefined'
      ? (parseUrlDeepLinkParams(window.location.search).watermarkText ?? 'CONFIDENTIAL')
      : 'CONFIDENTIAL',
  );
  const [wmLogoBytes, setWmLogoBytes] = useState<Uint8Array | null>(null);
  const [wmPlacement, setWmPlacement] = useState<WatermarkPlacement>(() => {
    if (typeof window === 'undefined') return 'diagonal';
    const rawPos = new URLSearchParams(window.location.search).get('position')?.toLowerCase();
    if (rawPos === 'tiled') return 'tile';
    return parseUrlDeepLinkParams(window.location.search).watermarkPlacement ?? 'diagonal';
  });
  const [wmOpacity, setWmOpacity] = useState(0.24);
  const [wmAngle, setWmAngle] = useState(() => {
    if (typeof window === 'undefined') return -35;
    const rawAngle = Number(new URLSearchParams(window.location.search).get('angle'));
    return Number.isFinite(rawAngle) && new URLSearchParams(window.location.search).has('angle')
      ? Math.max(-90, Math.min(90, Math.round(rawAngle)))
      : -35;
  });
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
  const [htmlPageSize, setHtmlPageSize] = useState<'a4' | 'letter'>(() => {
    if (typeof window === 'undefined') return 'a4';
    const ps = parseUrlDeepLinkParams(window.location.search).pageSize;
    return ps === 'letter' ? 'letter' : 'a4';
  });
  const [htmlOrientation, setHtmlOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [htmlMarginPt, setHtmlMarginPt] = useState(44);

  // 6. COMPARE PDF
  const [docA, setDocA] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [docB, setDocB] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [comparison, setComparison] = useState<PdfComparisonSummary | null>(null);
  const [visualDiffPreviews, setVisualDiffPreviews] = useState<
    Array<{ urlA: string; urlB: string; urlDiff: string }>
  >([]);
  const [compareTab, setCompareTab] = useState<'visual' | 'overlay' | 'text'>('visual');
  const [comparePageFilter, setComparePageFilter] = useState<number | 'all'>('all');
  const [overlaySplitPct, setOverlaySplitPct] = useState<number>(50);
  const [overlayBlendMode, setOverlayBlendMode] = useState<'wipe' | 'opacity'>('wipe');

  const inspectLoadedPdfForUnlock = useCallback(async (bytes: Uint8Array, sampleLocked = false) => {
    setUnlockErrorMsg(null);
    setUnlockedCleanBytes(null);
    setUnlockNeedsPassword(false);
    setUnlockStatusKind('inspecting');
    setIsSampleLockedPdf(sampleLocked);
    try {
      let wasInputEncrypted = false;
      try {
        const probe = await PDFDocument.load(bytes, { updateMetadata: false });
        wasInputEncrypted = probe.isEncrypted;
      } catch {
        wasInputEncrypted = true;
      }
      const unlocked = await unlockPdfBytes(bytes, '');
      setUnlockNeedsPassword(false);
      setUnlockedCleanBytes(unlocked.bytes);
      setUnlockedPageCount(unlocked.pageCount);
      setUnlockStatusKind(wasInputEncrypted ? 'owner-stripped' : 'already-unlocked');
    } catch (err) {
      setUnlockStatusKind('idle');
      if (err instanceof UnlockPdfError && err.code === 'PASSWORD_REQUIRED') {
        setUnlockNeedsPassword(true);
      } else if (err instanceof UnlockPdfError) {
        setUnlockErrorMsg(err.message);
      }
    }
  }, []);

  useEffect(() => {
    if (acceptsSharedSinglePdf && initialPdf && (!pdfBytes || initialPdf.id !== handedOffId)) {
      setPdfName(initialPdf.name);
      setPdfBytes(initialPdf.bytes);
      setHandedOffId(initialPdf.id);
      setPresetCache({});
      setUnlockPassword('');
      if (toolSlug === 'unlock-pdf') {
        void inspectLoadedPdfForUnlock(initialPdf.bytes, false);
      }
    }
  }, [acceptsSharedSinglePdf, handedOffId, initialPdf, inspectLoadedPdfForUnlock, pdfBytes, toolSlug]);

  // Also inspect unlock status when switching into unlock-pdf while a PDF is already loaded!
  useEffect(() => {
    if (
      toolSlug === 'unlock-pdf' &&
      pdfBytes &&
      unlockStatusKind === 'idle' &&
      !unlockNeedsPassword &&
      !unlockErrorMsg
    ) {
      void inspectLoadedPdfForUnlock(pdfBytes, isSampleLockedPdf);
    }
  }, [
    inspectLoadedPdfForUnlock,
    isSampleLockedPdf,
    pdfBytes,
    toolSlug,
    unlockErrorMsg,
    unlockNeedsPassword,
    unlockStatusKind,
  ]);

  // Inspect page count of loaded single PDF for live page-number preview
  useEffect(() => {
    if (!pdfBytes) return;
    let cancelled = false;
    PDFDocument.load(pdfBytes, { updateMetadata: false })
      .then((doc) => {
        if (!cancelled) setLoadedPdfPageCount(Math.max(1, doc.getPageCount()));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // 1-Click Live Compression Size Preview
  useEffect(() => {
    if (toolSlug !== 'compress-pdf' || !pdfBytes) return;
    if (presetCache[compressLevel]) return;
    let cancelled = false;
    setIsPreviewingPreset(true);
    compressPdfBytes(pdfBytes, { level: compressLevel })
      .then((res) => {
        if (!cancelled) {
          setPresetCache((prev) => ({ ...prev, [compressLevel]: res }));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsPreviewingPreset(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compressLevel, pdfBytes, presetCache, toolSlug]);

  const activeCompressResult = presetCache[compressLevel] ?? null;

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

  const handleSelectSinglePdf = async (file: File, options?: { isSampleLocked?: boolean }) => {
    setIsBusy(true);
    try {
      if (toolSlug === 'unlock-pdf') {
        if (file.size === 0) {
          throw new CorruptDocumentError(file.name, 'file is empty (0 bytes)');
        }
        const bytes = await readBlobBytes(file);
        const detected = detectFileFormat(bytes, file.name, file.type);
        if (!detected) {
          throw new UnsupportedFormatError(file.name);
        }
        if (!hasPdfMagicHeader(bytes)) {
          if (detected === 'pdf') {
            throw new CorruptDocumentError(file.name, 'missing %PDF- file header');
          }
          throw new Error(
            `"${file.name}" is a ${detected.toUpperCase()} image, not a PDF. Choose a .pdf document to unlock.`,
          );
        }

        // Probe encryption / structural validity before replacing active PDF state
        try {
          let wasInputEncrypted = false;
          try {
            const probe = await PDFDocument.load(bytes, { updateMetadata: false });
            wasInputEncrypted = probe.isEncrypted;
          } catch {
            wasInputEncrypted = true;
          }
          const unlocked = await unlockPdfBytes(bytes, '');
          onError('');
          setPdfName(file.name);
          setPdfBytes(bytes);
          setPresetCache({});
          setUnlockPassword('');
          setUnlockErrorMsg(null);
          setUnlockNeedsPassword(false);
          setIsSampleLockedPdf(Boolean(options?.isSampleLocked));
          setUnlockedCleanBytes(unlocked.bytes);
          setUnlockedPageCount(unlocked.pageCount);
          setUnlockStatusKind(wasInputEncrypted ? 'owner-stripped' : 'already-unlocked');
        } catch (err) {
          if (err instanceof UnlockPdfError && err.code === 'PASSWORD_REQUIRED') {
            onError('');
            setPdfName(file.name);
            setPdfBytes(bytes);
            setPresetCache({});
            setUnlockPassword('');
            setUnlockErrorMsg(null);
            setUnlockedCleanBytes(null);
            setIsSampleLockedPdf(Boolean(options?.isSampleLocked));
            setUnlockStatusKind('idle');
            setUnlockNeedsPassword(true);
          } else {
            throw err;
          }
        }
        return;
      }

      const { bytes, pageCount } = await validateOpenablePdfFile(file);
      onError('');
      setPdfName(file.name);
      setPdfBytes(bytes);
      setLoadedPdfPageCount(Math.max(1, pageCount));
      setPresetCache({});
      setUnlockPassword('');
      setUnlockErrorMsg(null);
      await onSyncSharedPdf(file);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not open PDF file.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectComparePdf = async (slot: 'a' | 'b', file: File) => {
    setIsBusy(true);
    try {
      const { bytes } = await validateOpenablePdfFile(file);
      onError('');
      if (slot === 'a') {
        setDocA({ name: file.name, bytes });
      } else {
        setDocB({ name: file.name, bytes });
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not open PDF for comparison.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSingleSample = async () => {
    setIsBusy(true);
    try {
      const sample = await generateSingleSamplePdfFile();
      await handleSelectSinglePdf(sample, { isSampleLocked: false });
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadLockedSample = async () => {
    setIsBusy(true);
    try {
      const locked = createSampleLockedPdfFile('openpdf');
      await handleSelectSinglePdf(locked, { isSampleLocked: true });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunCompress = async () => {
    if (!pdfBytes || busyRef.current) return;
    busyRef.current = true;
    setIsBusy(true);
    try {
      const res =
        presetCache[compressLevel] ??
        (await compressPdfBytes(pdfBytes, { level: compressLevel }));
      setPresetCache((prev) => ({ ...prev, [compressLevel]: res }));
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: res.bytes,
        filename: `${stem}-compressed.pdf`,
        mimeType: 'application/pdf',
        summary: `${formatBytes(res.originalBytes)} → ${formatBytes(res.compressedBytes)} (${res.savedPercent}% saved • ${compressLevel})`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Compression failed.');
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleRunUnlock = async () => {
    if (!pdfBytes || busyRef.current) return;
    const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');

    if (
      unlockedCleanBytes &&
      (unlockStatusKind === 'already-unlocked' ||
        unlockStatusKind === 'owner-stripped' ||
        unlockStatusKind === 'password-decrypted')
    ) {
      onExportComplete({
        bytes: unlockedCleanBytes,
        filename: `${stem}-unlocked.pdf`,
        mimeType: 'application/pdf',
        summary:
          unlockStatusKind === 'already-unlocked'
            ? `Already unlocked (${unlockedPageCount} pages)`
            : `Unlocked (${unlockedPageCount} pages)`,
      });
      return;
    }

    busyRef.current = true;
    setIsBusy(true);
    setUnlockErrorMsg(null);
    try {
      const res = await unlockPdfBytes(pdfBytes, unlockPassword);
      setUnlockNeedsPassword(false);
      setUnlockedCleanBytes(res.bytes);
      setUnlockedPageCount(res.pageCount);
      setUnlockStatusKind(unlockPassword ? 'password-decrypted' : 'already-unlocked');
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
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleRunRotateExport = async () => {
    if (!pdfBytes || busyRef.current) return;
    busyRef.current = true;
    setIsBusy(true);
    try {
      const out =
        rotateDelta === 0
          ? pdfBytes
          : await rotatePdfBytes(pdfBytes, { delta: rotateDelta, target: rotateTarget });
      const stem = sanitizeOutputStem(pdfName.replace(/\.[^.]+$/, ''), 'openpdf');
      onExportComplete({
        bytes: out,
        filename: `${stem}-rotated.pdf`,
        mimeType: 'application/pdf',
        summary: rotateDelta === 0 ? 'Original 0° orientation' : `Rotated ${rotateTarget} (${rotateDelta}°)`,
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Rotation failed.');
    } finally {
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleRunPageNumbersExport = async () => {
    if (!pdfBytes || busyRef.current) return;
    busyRef.current = true;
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
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const handleRunWatermarkExport = async () => {
    if (!pdfBytes || busyRef.current) return;
    busyRef.current = true;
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
      busyRef.current = false;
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
      if (added.length > 0) {
        onError('');
        setScans((prev) => [...prev, ...added]);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to decode scan photo.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSampleScan = useCallback((initialFilter?: ScanFilterMode) => {
    const sample = generateSampleScanPhoto();
    const filter: ScanFilterMode = initialFilter ?? 'magic-color';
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
  }, []);

  // Auto-load ?sample=1 for standalone tools that do not consume shared single-PDF handoff
  const standaloneSampleLoadedRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const deep = parseUrlDeepLinkParams(window.location.search);
    if (!deep.sample) return;
    if (standaloneSampleLoadedRef.current === toolSlug) return;

    if (toolSlug === 'pdf-scanner' && scans.length === 0) {
      standaloneSampleLoadedRef.current = toolSlug;
      handleLoadSampleScan(deep.scanFilter);
    } else if (toolSlug === 'compare-pdf' && !docA && !docB) {
      standaloneSampleLoadedRef.current = toolSlug;
      void generateSampleComparePair().then(({ fileA, fileB, bytesA, bytesB }) => {
        setDocA({ name: fileA.name, bytes: bytesA });
        setDocB({ name: fileB.name, bytes: bytesB });
      });
    }
  }, [docA, docB, handleLoadSampleScan, scans.length, toolSlug]);

  const handleExportScans = async () => {
    if (scans.length === 0 || busyRef.current) return;
    busyRef.current = true;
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
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const sanitizedPreviewDoc = useMemo(() => sanitizeHtmlForPreview(htmlCode), [htmlCode]);

  const handleExportHtmlPdf = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setIsBusy(true);
    try {
      const out = await convertHtmlToPdfBytes(htmlCode, {
        pageSize: htmlPageSize,
        orientation: htmlOrientation,
        marginPt: clampFiniteNumber(htmlMarginPt, 18, 120, 44),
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
      busyRef.current = false;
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
        setComparePageFilter('all');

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
            if (pA) await pA.destroy().catch(() => {});
            if (pB) await pB.destroy().catch(() => {});
            await tA.destroy().catch(() => {});
            await tB.destroy().catch(() => {});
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
    if (!comparison || busyRef.current) return;
    busyRef.current = true;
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
      busyRef.current = false;
      setIsBusy(false);
    }
  };

  const hasMobileStickyDock =
    (toolSlug === 'pdf-scanner' && scans.length > 0) ||
    toolSlug === 'html-to-pdf' ||
    (toolSlug === 'compare-pdf' && Boolean(comparison));

  const visibleComparedPages = useMemo(() => {
    if (!comparison) return [];
    const withIdx = comparison.pages.map((pg, idx) => ({ pg, idx }));
    if (comparePageFilter === 'all') return withIdx;
    return withIdx.filter((item) => item.pg.pageNumber === comparePageFilter);
  }, [comparePageFilter, comparison]);

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        const dropped = Array.from(e.dataTransfer.files ?? []);
        if (dropped.length === 0) return;
        if (acceptsSharedSinglePdf) {
          void handleSelectSinglePdf(dropped[0]);
        } else if (toolSlug === 'compare-pdf') {
          if (dropped.length >= 2) {
            void handleSelectComparePdf('a', dropped[0]);
            void handleSelectComparePdf('b', dropped[1]);
          } else {
            void handleSelectComparePdf(docA ? 'b' : 'a', dropped[0]);
          }
        } else if (toolSlug === 'pdf-scanner') {
          void addScanFiles(dropped);
        } else if (toolSlug === 'html-to-pdf') {
          void dropped[0].text().then((txt) => setHtmlCode(txt));
        }
      }}
      className={`space-y-5 ${hasMobileStickyDock ? 'pb-mobile-dock' : ''}`}
    >
      <input
        ref={pdfInputRef}
        type="file"
        data-testid="standalone-pdf-input"
        data-agent-file-input={acceptsSharedSinglePdf ? 'primary' : undefined}
        accept=".pdf,application/pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleSelectSinglePdf(f);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {/* Empty single-PDF drop card */}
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
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              data-testid={`${toolSlug}-choose-pdf`}
              disabled={isBusy}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-indigo-700"
            >
              <FileUp className="h-4 w-4" />
              <span>Select PDF File</span>
            </button>
            {toolSlug === 'unlock-pdf' && (
              <button
                type="button"
                data-testid="unlock-load-locked-sample"
                data-agent-action="load-sample"
                disabled={isBusy}
                onClick={() => void handleLoadLockedSample()}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
              >
                <KeyRound className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <span>Try Locked PDF</span>
              </button>
            )}
            <button
              type="button"
              data-testid={
                toolSlug === 'compress-pdf' ? 'compress-load-sample' : 'standalone-load-sample'
              }
              data-agent-action="load-sample"
              disabled={isBusy}
              onClick={() => void handleLoadSingleSample()}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>{toolSlug === 'unlock-pdf' ? 'Try Unlocked PDF' : 'Load Sample PDF'}</span>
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
                  className="inline-flex items-center rounded-xl bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  {sharedWorkspacePageCount > 0 ? sharedWorkspacePageCount : loadedPdfPageCount} Pages
                </span>
              </div>
              <p
                data-testid="compress-loaded-filename"
                className="text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                {pdfName} ({formatBytes(pdfBytes.byteLength)})
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold lg:min-h-[40px] dark:border-slate-700 dark:bg-slate-800"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Replace PDF</span>
            </button>
          </div>

          <select
            data-testid="compress-level-select"
            aria-label="Compression level"
            value={compressLevel}
            onChange={(e) => setCompressLevel(e.target.value as PdfCompressionLevel)}
            className="sr-only"
          >
            <option value="recommended">Recommended</option>
            <option value="extreme">Extreme</option>
            <option value="lossless">Lossless</option>
          </select>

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
            ).map((p) => {
              const cached = presetCache[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`compress-preset-${p.id}`}
                  aria-pressed={compressLevel === p.id}
                  onClick={() => setCompressLevel(p.id)}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                    compressLevel === p.id
                      ? 'border-indigo-600 bg-indigo-50/80 ring-2 ring-indigo-500/25 dark:border-indigo-400 dark:bg-indigo-500/15'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                        {p.title}
                      </p>
                      {cached ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                          {formatBytes(cached.compressedBytes)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{p.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {isPreviewingPreset && !activeCompressResult ? (
            <div className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              <span>Calculating {compressLevel} size locally…</span>
            </div>
          ) : activeCompressResult ? (
            <div
              data-testid="compression-stats-card"
              className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 text-center dark:border-emerald-800 dark:bg-emerald-950/35"
            >
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">Original</span>
                <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {formatBytes(activeCompressResult.originalBytes)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">
                  Compressed ({compressLevel})
                </span>
                <span
                  data-testid="compress-output-size"
                  className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300"
                >
                  {formatBytes(activeCompressResult.compressedBytes)}
                </span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold text-slate-500">Saved</span>
                <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                  {activeCompressResult.savedPercent}%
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
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-45"
          >
            <Minimize2 className="h-4 w-4" />
            <span>
              {isBusy
                ? 'Compressing Locally…'
                : activeCompressResult
                  ? `Download Compressed PDF (${formatBytes(activeCompressResult.compressedBytes)})`
                  : 'Compress & Download PDF'}
            </span>
          </button>
        </div>
      )}

      {/* 2. UNLOCK PDF */}
      {toolSlug === 'unlock-pdf' && pdfBytes && (
        <div className="mx-auto max-w-2xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">Unlock PDF</h1>
              <p className="truncate text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {!isSampleLockedPdf ? (
                <button
                  type="button"
                  data-testid="unlock-switch-to-locked-sample"
                  onClick={() => void handleLoadLockedSample()}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 lg:min-h-[38px] lg:px-2.5 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Try Locked PDF</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold lg:min-h-[38px] dark:border-slate-700 dark:bg-slate-800"
              >
                Replace PDF
              </button>
            </div>
          </div>

          {unlockStatusKind === 'already-unlocked' ? (
            <div
              role="status"
              data-testid="unlock-already-unlocked-banner"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-extrabold">This PDF is already unlocked</p>
                <p className="mt-0.5 text-emerald-800 dark:text-emerald-200/90">
                  No open password or owner restrictions were detected on{' '}
                  <strong>{pdfName}</strong> ({unlockedPageCount}{' '}
                  {unlockedPageCount === 1 ? 'page' : 'pages'}). You can use it right away or save a
                  clean copy below.
                </p>
              </div>
            </div>
          ) : unlockStatusKind === 'owner-stripped' ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100"
            >
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-extrabold">Owner restrictions removed automatically</p>
                <p className="mt-0.5 text-emerald-800 dark:text-emerald-200/90">
                  Print, copy, and edit restrictions were stripped locally ({unlockedPageCount}{' '}
                  {unlockedPageCount === 1 ? 'page' : 'pages'}).
                </p>
              </div>
            </div>
          ) : unlockStatusKind === 'password-decrypted' ? (
            <div
              role="status"
              data-testid="unlock-decrypted-banner"
              className="flex items-start gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 text-xs text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100"
            >
              <LockOpen className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="font-extrabold">PDF Unlocked Successfully!</p>
                <p className="mt-0.5 text-emerald-800 dark:text-emerald-200/90">
                  Decrypted {unlockedPageCount} {unlockedPageCount === 1 ? 'page' : 'pages'} 100%
                  locally in browser memory — password permanently removed.
                </p>
              </div>
            </div>
          ) : null}

          {(unlockNeedsPassword || unlockErrorMsg) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleRunUnlock();
              }}
              className="space-y-3"
            >
              {isSampleLockedPdf ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/35 dark:text-amber-200">
                  <span>
                    Sample encrypted PDF loaded — password is{' '}
                    <code className="rounded bg-amber-200/70 px-1.5 py-0.5 font-mono font-bold dark:bg-amber-900">
                      openpdf
                    </code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockPassword('openpdf');
                      setUnlockErrorMsg(null);
                    }}
                    className="inline-flex min-h-11 items-center rounded-lg bg-amber-600 px-3 py-1 text-xs font-bold text-white hover:bg-amber-700 lg:min-h-8 lg:px-2.5 lg:text-[11px]"
                  >
                    Fill &ldquo;openpdf&rdquo;
                  </button>
                </div>
              ) : null}

              <div>
                <label htmlFor="unlock-pwd" className="mb-1.5 block text-xs font-bold">
                  Document Open Password (decrypted 100% locally)
                </label>
                <div className="flex min-w-0 gap-2">
                  <input
                    id="unlock-pwd"
                    data-testid="input-unlock-password"
                    type={showPassword ? 'text' : 'password'}
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter PDF password..."
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base lg:text-sm dark:border-slate-700 dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    data-testid="btn-toggle-password-visibility"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-50 dark:border-slate-700 dark:bg-slate-800"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {unlockErrorMsg && (
                <p
                  role="alert"
                  data-testid="unlock-error-msg"
                  className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  {unlockErrorMsg}
                </p>
              )}

              <button
                type="submit"
                data-testid="btn-run-unlock"
                data-agent-action="export"
                disabled={isBusy}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-45"
              >
                <LockOpen className="h-4 w-4" />
                <span>{isBusy ? 'Decrypting…' : 'Unlock & Export Clean PDF'}</span>
              </button>
            </form>
          )}

          {unlockStatusKind === 'inspecting' ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
              <span>Checking PDF encryption locally…</span>
            </div>
          ) : !unlockNeedsPassword && !unlockErrorMsg ? (
            <button
              type="button"
              data-testid="btn-run-unlock"
              data-agent-action="export"
              disabled={isBusy}
              onClick={() => void handleRunUnlock()}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              <span>
                {unlockStatusKind === 'already-unlocked'
                  ? 'Download Clean Copy (.pdf)'
                  : 'Download Unlocked PDF'}
              </span>
            </button>
          ) : null}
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
              className="min-h-11 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold lg:min-h-[40px] dark:border-slate-700 dark:bg-slate-800"
            >
              Replace PDF
            </button>
          </div>

          <div data-testid="rotate-batch-pills" className="mt-4 flex flex-wrap gap-2">
            {(
              [
                { label: 'All 90° CW', target: 'all', delta: 90, testId: 'pill-rotate-all-cw' },
                { label: 'All 90° CCW', target: 'all', delta: -90, testId: 'pill-rotate-all-ccw' },
                { label: '180°', target: 'all', delta: 180, testId: 'pill-rotate-180' },
                { label: 'Portrait Only', target: 'portrait', delta: 90, testId: 'pill-rotate-portrait' },
                { label: 'Landscape Only', target: 'landscape', delta: 90, testId: 'pill-rotate-landscape' },
                { label: 'Even Pages', target: 'even', delta: 90, testId: 'pill-rotate-even' },
                { label: 'Odd Pages', target: 'odd', delta: 90, testId: 'pill-rotate-odd' },
              ] as const
            ).map((pill) => {
              const active = rotateTarget === pill.target && rotateDelta === pill.delta;
              return (
                <button
                  key={pill.label}
                  type="button"
                  data-testid={pill.testId}
                  onClick={() => {
                    setRotateTarget(pill.target);
                    setRotateDelta(pill.delta);
                  }}
                  className={`min-h-11 rounded-xl border px-3.5 py-2 text-xs font-bold transition lg:min-h-[42px] ${
                    active
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="pill-rotate-reset"
              disabled={rotateDelta === 0}
              onClick={() => {
                setRotateTarget('all');
                setRotateDelta(0);
              }}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 disabled:opacity-40 lg:min-h-[42px] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Reset (0°)
            </button>
          </div>

          <button
            type="button"
            data-testid="btn-export-rotate-pdf"
            data-agent-action="export"
            disabled={isBusy}
            onClick={() => void handleRunRotateExport()}
            className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
          >
            <RotateCw className="h-4 w-4" />
            <span>Export Rotated PDF</span>
          </button>
        </div>
      )}

      {/* 4. ADD PAGE NUMBERS */}
      {toolSlug === 'page-numbers' && pdfBytes && (
        <div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Add Page Numbers
              </h1>
              <p className="truncate text-xs font-semibold text-slate-500">
                {pdfName} ({loadedPdfPageCount} {loadedPdfPageCount === 1 ? 'page' : 'pages'})
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold lg:min-h-[40px] dark:border-slate-700 dark:bg-slate-800"
            >
              Replace PDF
            </button>
          </div>

          {/* Live cover-skip & formatted number preview strip */}
          <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            {Array.from({ length: Math.min(3, Math.max(1, loadedPdfPageCount)) }, (_, idx) => {
              const pNum1 = idx + 1;
              const skipped = pNum1 < pnStartPage;
              const totalNumbered = Math.max(1, loadedPdfPageCount - (pnStartPage - 1));
              const dispTotal = pnStartNumber + totalNumbered - 1;
              const dispVal = pnStartNumber + (pNum1 - pnStartPage);
              return (
                <div
                  key={pNum1}
                  className="relative flex h-24 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-center shadow-2xs dark:border-slate-700 dark:bg-slate-900"
                >
                  <span className="text-[10px] font-bold text-slate-400">Page #{pNum1}</span>
                  {skipped ? (
                    <span
                      data-testid="pagenum-skipped-badge"
                      className="mt-1 rounded-full bg-slate-900/80 px-2 py-0.5 text-[10px] font-semibold text-white"
                    >
                      Cover — Unnumbered
                    </span>
                  ) : (
                    <span
                      data-testid="pagenum-live-overlay"
                      style={{ color: pnColor }}
                      className="mt-1 text-xs font-extrabold"
                    >
                      {formatPreviewPageNumber(dispVal, dispTotal, pnFormat)}
                    </span>
                  )}
                </div>
              );
            })}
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
                data-testid={`pagenum-pos-${pos}`}
                onClick={() => setPnPosition(pos)}
                className={`min-h-11 rounded-xl border px-2 text-xs font-bold capitalize lg:min-h-[42px] ${
                  pnPosition === pos
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {pos.replace('-', ' ')}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pn-format" className="mb-1 block text-xs font-semibold">
                Format
              </label>
              <select
                id="pn-format"
                data-testid="select-pagenum-format"
                value={pnFormat}
                onChange={(e) => setPnFormat(e.target.value as PageNumberFormatStyle)}
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="numeric">1, 2, 3</option>
                <option value="page-x">Page 1</option>
                <option value="x-of-n">1 / N</option>
                <option value="page-x-of-n">Page 1 of N</option>
                <option value="roman-lower">i, ii, iii</option>
                <option value="roman-upper">I, II, III</option>
              </select>
            </div>
            <div>
              <label htmlFor="pn-start-page" className="mb-1 block text-xs font-semibold">
                Start on Page
              </label>
              <input
                id="pn-start-page"
                data-testid="input-pagenum-start"
                type="number"
                min={1}
                max={10000}
                value={pnStartPage}
                onChange={(e) =>
                  setPnStartPage(clampFiniteInt(Number(e.target.value), 1, 10000, 1))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="pn-first-num" className="mb-1 block text-xs font-semibold">
                First Number
              </label>
              <input
                id="pn-first-num"
                data-testid="input-pagenum-first-number"
                type="number"
                min={1}
                max={1000000}
                value={pnStartNumber}
                onChange={(e) =>
                  setPnStartNumber(clampFiniteInt(Number(e.target.value), 1, 1000000, 1))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              data-testid="input-pagenum-font-size"
              min={8}
              max={32}
              value={pnFontSize}
              onChange={(e) =>
                setPnFontSize(clampFiniteNumber(Number(e.target.value), 6, 72, 11))
              }
              aria-label="Font size"
              className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-base lg:text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="number"
              data-testid="input-pagenum-margin"
              min={10}
              max={96}
              value={pnMarginPt}
              onChange={(e) =>
                setPnMarginPt(clampFiniteNumber(Number(e.target.value), 4, 144, 24))
              }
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
            data-agent-action="export"
            disabled={isBusy}
            onClick={() => void handleRunPageNumbersExport()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
          >
            <Download className="h-4 w-4" />
            <span>Export Numbered PDF</span>
          </button>
        </div>
      )}

      {/* 5. ADD WATERMARK */}
      {toolSlug === 'watermark-pdf' && pdfBytes && (
        <div className="mx-auto max-w-3xl space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
                Add Watermark
              </h1>
              <p className="truncate text-xs font-semibold text-slate-500">{pdfName}</p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="min-h-11 shrink-0 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold lg:min-h-[40px] dark:border-slate-700 dark:bg-slate-800"
            >
              Replace PDF
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              data-testid="watermark-kind-text"
              onClick={() => setWmKind('text')}
              className={`min-h-11 rounded-lg text-xs font-bold lg:min-h-[40px] ${
                wmKind === 'text' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
              }`}
            >
              Text Watermark
            </button>
            <button
              type="button"
              data-testid="watermark-kind-image"
              onClick={() => setWmKind('image')}
              className={`min-h-11 rounded-lg text-xs font-bold lg:min-h-[40px] ${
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
                data-testid="input-watermark-text"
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
            <label className="flex min-h-[48px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              <Upload className="h-4 w-4 text-indigo-600" />
              <span>{wmLogoBytes ? 'Replace Uploaded Logo' : 'Upload PNG or JPG Logo'}</span>
              <input
                type="file"
                data-testid="watermark-logo-input"
                accept="image/png,image/jpeg"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  if (f.size === 0) {
                    onError(`"${f.name}" is empty (0 bytes). Please upload a valid PNG or JPG logo.`);
                    return;
                  }
                  const raw = await readBlobBytes(f);
                  const fmt = detectFileFormat(raw, f.name, f.type);
                  if (fmt !== 'png' && fmt !== 'jpeg') {
                    onError(`"${f.name}" is not a valid PNG or JPG image.`);
                    return;
                  }
                  onError('');
                  setWmLogoBytes(raw);
                }}
                className="sr-only"
              />
            </label>
          )}

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'diagonal', label: 'Diagonal (-45°)', testId: 'watermark-pos-diagonal' },
                { id: 'tile', label: 'Tiled Mosaic Repeat', testId: 'watermark-pos-tiled' },
                { id: 'center', label: 'Center', testId: 'watermark-pos-center' },
                { id: 'top-left', label: 'Top Left', testId: 'watermark-pos-top-left' },
                { id: 'top-center', label: 'Top Center', testId: 'watermark-pos-top-center' },
                { id: 'top-right', label: 'Top Right', testId: 'watermark-pos-top-right' },
                { id: 'bottom-left', label: 'Bottom Left', testId: 'watermark-pos-bottom-left' },
                { id: 'bottom-center', label: 'Bottom Center', testId: 'watermark-pos-bottom-center' },
                { id: 'bottom-right', label: 'Bottom Right', testId: 'watermark-pos-bottom-right' },
              ] as const
            ).map((pl) => (
              <button
                key={pl.id}
                type="button"
                data-testid={pl.testId}
                onClick={() => setWmPlacement(pl.id)}
                className={`min-h-11 rounded-xl border px-3 text-xs font-bold lg:min-h-[38px] ${
                  wmPlacement === pl.id
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {pl.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <span className="block text-[11px] font-semibold">
                Opacity ({Math.round(wmOpacity * 100)}%)
              </span>
              <input
                type="range"
                data-testid="input-watermark-opacity"
                aria-label="Watermark opacity"
                min={8}
                max={95}
                value={Math.round(wmOpacity * 100)}
                onChange={(e) =>
                  setWmOpacity(clampFiniteNumber(Number(e.target.value) / 100, 0.05, 1, 0.24))
                }
                className="h-6 w-full accent-indigo-600"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold">Angle ({wmAngle}°)</span>
              <input
                type="range"
                data-testid="input-watermark-angle"
                aria-label="Watermark rotation angle"
                min={-90}
                max={90}
                value={wmAngle}
                onChange={(e) =>
                  setWmAngle(clampFiniteNumber(Number(e.target.value), -180, 180, -35))
                }
                className="h-6 w-full accent-indigo-600"
              />
            </div>
            <div>
              <span className="block text-[11px] font-semibold">Size ({wmFontSize} pt)</span>
              <input
                type="range"
                data-testid="input-watermark-fontsize"
                aria-label="Watermark font size"
                min={16}
                max={96}
                value={wmFontSize}
                onChange={(e) =>
                  setWmFontSize(clampFiniteNumber(Number(e.target.value), 8, 144, 44))
                }
                className="h-6 w-full accent-indigo-600"
              />
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-export-watermark-pdf"
            data-agent-action="export"
            disabled={isBusy}
            onClick={() => void handleRunWatermarkExport()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white hover:bg-indigo-700"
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
            data-testid="scanner-file-input"
            data-agent-file-input="primary"
            accept="image/*"
            capture="environment"
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void addScanFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />
          <input
            ref={scanGalleryInputRef}
            type="file"
            data-testid="scanner-gallery-input"
            accept="image/*"
            multiple
            onChange={(e) => {
              if (e.target.files?.length) void addScanFiles(e.target.files);
              e.target.value = '';
            }}
            className="sr-only"
          />

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <h1
              data-testid="hero-tool-heading"
              className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white"
            >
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
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 sm:text-sm"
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
                data-testid="btn-scan-capture"
                onClick={() => scanFileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Camera className="h-4 w-4 text-indigo-600" />
                <span>Take Photo</span>
              </button>

              <button
                type="button"
                data-testid="btn-scan-upload"
                onClick={() => scanGalleryInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <FileUp className="h-4 w-4 text-indigo-600" />
                <span>Upload Photos</span>
              </button>

              <button
                type="button"
                data-testid="btn-scan-load-sample"
                data-agent-action="load-sample"
                onClick={() => handleLoadSampleScan()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Sparkles className="h-4 w-4 text-amber-500" />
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
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-indigo-600 px-6 text-sm font-extrabold text-white"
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
                    <div className="flex items-center justify-between gap-1 border-b border-slate-100 px-3 py-1.5 dark:border-slate-800">
                      <span className="truncate text-xs font-bold">Scan #{idx + 1}</span>
                      <div className="flex shrink-0 items-center gap-0.5">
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
                          aria-label={`Move scan ${idx + 1} earlier`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-slate-100 disabled:opacity-30 lg:min-h-8 lg:min-w-8 dark:hover:bg-slate-800"
                        >
                          <ArrowUp className="h-4 w-4" />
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
                          aria-label={`Move scan ${idx + 1} later`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-slate-100 disabled:opacity-30 lg:min-h-8 lg:min-w-8 dark:hover:bg-slate-800"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          data-testid="btn-rotate-scan"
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
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl hover:bg-slate-100 lg:min-h-8 lg:min-w-8 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setScans((prev) => prev.filter((s) => s.id !== scan.id))
                          }
                          aria-label="Delete scan"
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-rose-600 hover:bg-rose-50 lg:min-h-8 lg:min-w-8 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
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
                    <div className="grid grid-cols-2 gap-1.5 border-t border-slate-100 p-2.5 dark:border-slate-800">
                      {(
                        [
                          { id: 'magic-color', label: 'Magic Color' },
                          { id: 'bw-document', label: 'B&W Document' },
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
                          className={`min-h-11 rounded-lg px-2 text-xs font-bold lg:min-h-[38px] lg:text-[11px] ${
                            scan.filter === flt.id
                              ? 'bg-indigo-600 text-white'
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
                data-agent-action="export"
                disabled={isBusy}
                onClick={() => void handleExportScans()}
                className="hidden min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white lg:flex"
              >
                <Download className="h-4 w-4" />
                <span>Export Scanned A4 PDF ({scans.length})</span>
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
            data-agent-file-input="primary"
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
              <h1
                data-testid="hero-tool-heading"
                className="text-lg font-extrabold text-slate-900 sm:text-xl dark:text-white"
              >
                Convert HTML to Multi-Page PDF
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {(['invoice', 'resume', 'report'] as const).map((tplKey) => (
                  <button
                    key={tplKey}
                    type="button"
                    data-testid={`html-template-${tplKey}`}
                    onClick={() => setHtmlCode(HTML_TEMPLATES[tplKey].html)}
                    className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold lg:min-h-[38px] dark:border-slate-700 dark:bg-slate-800"
                  >
                    {HTML_TEMPLATES[tplKey].label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => htmlFileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold lg:min-h-[38px] dark:border-slate-700 dark:bg-slate-900"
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
                data-agent-action="export"
                disabled={isBusy}
                onClick={() => void handleExportHtmlPdf()}
                className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 lg:inline-flex"
              >
                <Download className="h-4 w-4" />
                <span>Convert HTML to PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1 lg:hidden dark:bg-slate-800">
            <button
              type="button"
              data-testid="html-tab-code"
              onClick={() => setHtmlMobileTab('code')}
              className={`min-h-11 rounded-lg text-xs font-bold ${
                htmlMobileTab === 'code' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white' : ''
              }`}
            >
              HTML Code
            </button>
            <button
              type="button"
              data-testid="html-tab-preview"
              onClick={() => setHtmlMobileTab('preview')}
              className={`min-h-11 rounded-lg text-xs font-bold ${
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
                data-testid="textarea-html-source"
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
                data-testid="html-preview-iframe"
                sandbox=""
                referrerPolicy="no-referrer"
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
            data-testid="compare-input-a"
            data-agent-file-input="primary"
            accept=".pdf,application/pdf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleSelectComparePdf('a', f);
            }}
            className="sr-only"
          />
          <input
            ref={compareInputBRef}
            type="file"
            data-testid="compare-input-b"
            data-agent-file-input="secondary"
            accept=".pdf,application/pdf"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleSelectComparePdf('b', f);
            }}
            className="sr-only"
          />

          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1
                  data-testid="hero-tool-heading"
                  className="text-xl font-extrabold text-slate-900 sm:text-2xl dark:text-white"
                >
                  Compare Two PDF Documents
                </h1>
                <p className="mt-1 text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                  {meta.description}
                </p>
              </div>
              <button
                type="button"
                data-testid="btn-compare-load-sample"
                data-agent-action="load-sample"
                disabled={isBusy}
                onClick={async () => {
                  const { fileA, fileB, bytesA, bytesB } = await generateSampleComparePair();
                  onError('');
                  setDocA({ name: fileA.name, bytes: bytesA });
                  setDocB({ name: fileB.name, bytes: bytesB });
                }}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 text-xs font-bold text-slate-800 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <Sparkles className="h-4 w-4 text-amber-500" />
                <span>Load Sample Original &amp; Revised PDFs</span>
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                data-testid="compare-dropzone-a"
                onClick={() => compareInputARef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleSelectComparePdf('a', f);
                }}
                className="flex min-h-24 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center dark:border-slate-700 dark:bg-slate-950/50"
              >
                <span className="text-xs font-extrabold">Original PDF A</span>
                <span className="mt-1 max-w-full truncate text-xs text-slate-500">
                  {docA ? `${docA.name} (${formatBytes(docA.bytes.byteLength)})` : 'Tap to choose Original PDF'}
                </span>
              </button>
              <button
                type="button"
                data-testid="compare-dropzone-b"
                onClick={() => compareInputBRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleSelectComparePdf('b', f);
                }}
                className="flex min-h-24 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center dark:border-slate-700 dark:bg-slate-950/50"
              >
                <span className="text-xs font-extrabold">Revised PDF B</span>
                <span className="mt-1 max-w-full truncate text-xs text-slate-500">
                  {docB ? `${docB.name} (${formatBytes(docB.bytes.byteLength)})` : 'Tap to choose Revised PDF'}
                </span>
              </button>
            </div>
          </div>

          {comparison && (
            <div data-testid="compare-results-panel" className="space-y-4">
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-900">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{comparison.overallSimilarityPercent}% Similar</span>
                    </span>
                    <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-900">
                      {comparison.changedPagesCount} of {comparison.maxPages} page(s) changed
                    </span>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    <div className="grid w-full grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:inline-flex sm:w-auto sm:flex-wrap dark:bg-slate-800">
                      <button
                        type="button"
                        data-testid="compare-mode-visual"
                        onClick={() => setCompareTab('visual')}
                        className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 text-xs font-bold sm:px-2.5 lg:min-h-[36px] ${
                          compareTab === 'visual' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
                        }`}
                      >
                        <Columns2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Side-by-Side</span>
                      </button>
                      <button
                        type="button"
                        data-testid="compare-mode-overlay"
                        onClick={() => setCompareTab('overlay')}
                        className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 text-xs font-bold sm:px-2.5 lg:min-h-[36px] ${
                          compareTab === 'overlay' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Overlay</span>
                      </button>
                      <button
                        type="button"
                        data-testid="compare-mode-text"
                        onClick={() => setCompareTab('text')}
                        className={`inline-flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 text-xs font-bold sm:px-2.5 lg:min-h-[36px] ${
                          compareTab === 'text' ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white' : ''
                        }`}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">Text Diff</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      data-testid="btn-export-comparison-report"
                      data-agent-action="export"
                      onClick={() => void handleExportCompareReport()}
                      className="hidden min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white hover:bg-indigo-700 lg:inline-flex"
                    >
                      <GitCompare className="h-4 w-4" />
                      <span>Export Comparison Report PDF</span>
                    </button>
                  </div>
                </div>

                {comparison.pages.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <button
                      type="button"
                      data-testid="compare-page-pill-all"
                      onClick={() => setComparePageFilter('all')}
                      className={`inline-flex min-h-11 items-center rounded-xl px-3 py-1 text-xs font-bold lg:min-h-[36px] ${
                        comparePageFilter === 'all'
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                          : 'border border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      All Pages ({comparison.pages.length})
                    </button>
                    {comparison.pages.map((pg) => (
                      <button
                        key={pg.pageNumber}
                        type="button"
                        data-testid={`compare-page-pill-${pg.pageNumber}`}
                        onClick={() => setComparePageFilter(pg.pageNumber)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 py-1 text-xs font-bold lg:min-h-[36px] ${
                          comparePageFilter === pg.pageNumber
                            ? 'bg-indigo-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <span>Page {pg.pageNumber}</span>
                        <span
                          className={`h-2 w-2 rounded-full ${
                            pg.hasChanges ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                ) : null}

                {compareTab === 'overlay' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setOverlayBlendMode('wipe')}
                        className={`inline-flex min-h-11 items-center rounded-lg px-3 py-1 text-xs font-bold lg:min-h-8 lg:px-2.5 ${
                          overlayBlendMode === 'wipe'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        Split Wipe
                      </button>
                      <button
                        type="button"
                        onClick={() => setOverlayBlendMode('opacity')}
                        className={`inline-flex min-h-11 items-center rounded-lg px-3 py-1 text-xs font-bold lg:min-h-8 lg:px-2.5 ${
                          overlayBlendMode === 'opacity'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        Opacity Blend
                      </button>
                    </div>
                    <div className="flex min-w-[180px] flex-1 items-center gap-2.5 sm:max-w-sm">
                      <span className="text-[11px] font-bold">Original A</span>
                      <input
                        type="range"
                        data-testid="compare-overlay-slider"
                        aria-label="Overlay comparison slider"
                        min={0}
                        max={100}
                        value={overlaySplitPct}
                        onChange={(e) => setOverlaySplitPct(Number(e.target.value))}
                        className="h-6 flex-1 accent-indigo-600"
                      />
                      <span className="text-[11px] font-bold">Revised B ({overlaySplitPct}%)</span>
                    </div>
                  </div>
                ) : null}
              </div>

              {visibleComparedPages.map(({ pg, idx }) => {
                const vis = visualDiffPreviews[idx];
                const hasTextChanges = pg.lineDiffs.some((d) => d.type !== 'unchanged');
                return (
                  <div
                    key={pg.pageNumber}
                    data-testid={`compare-page-card-${pg.pageNumber}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold">Page {pg.pageNumber}</h3>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            pg.hasChanges
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300'
                              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                          }`}
                        >
                          {pg.hasChanges ? 'Changes Detected' : 'Identical'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">
                        {pg.similarityPercent}% similarity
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
                    ) : compareTab === 'overlay' && vis ? (
                      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                        <div
                          data-testid="compare-overlay-stage"
                          className="relative mx-auto aspect-[210/297] max-h-[420px] overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700"
                        >
                          <img
                            src={vis.urlB}
                            alt={`Revised B page ${pg.pageNumber}`}
                            className="absolute inset-0 h-full w-full object-contain"
                          />
                          <img
                            src={vis.urlA}
                            alt={`Original A page ${pg.pageNumber}`}
                            style={
                              overlayBlendMode === 'wipe'
                                ? { clipPath: `inset(0 ${overlaySplitPct}% 0 0)` }
                                : { opacity: (100 - overlaySplitPct) / 100 }
                            }
                            className="absolute inset-0 h-full w-full object-contain"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-800 dark:bg-slate-950">
                        {!hasTextChanges ? (
                          <p className="mb-2 rounded-lg bg-emerald-100/80 px-2.5 py-1.5 font-sans text-xs font-semibold text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200">
                            No text additions or deletions detected on Page {pg.pageNumber}.
                          </p>
                        ) : null}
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

      {/* Sticky Mobile Action Dock (< lg) for tall scrolling standalone tools */}
      {hasMobileStickyDock && (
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
                if (toolSlug === 'pdf-scanner') void handleExportScans();
                else if (toolSlug === 'html-to-pdf') void handleExportHtmlPdf();
                else if (toolSlug === 'compare-pdf') void handleExportCompareReport();
              }}
              className="studio-mobile-dock-btn inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2 text-xs font-extrabold whitespace-nowrap text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>
                {toolSlug === 'pdf-scanner'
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
