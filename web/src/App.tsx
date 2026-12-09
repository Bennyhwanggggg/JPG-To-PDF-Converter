import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Download,
  FileStack,
  FileText,
  Moon,
  Plus,
  Redo2,
  RotateCw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { PDFDocument, rgb } from 'pdf-lib';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InstallAppModal } from './components/InstallAppModal';
import { InspectorControls } from './components/InspectorControls';
import { LightboxModal } from './components/LightboxModal';
import { MobileBottomSheet } from './components/MobileBottomSheet';
import { PageGrid } from './components/PageGrid';
import { parsePageRangeExpression } from './lib/pageRanges';
import {
  StandaloneToolsWorkspace,
  type CompletedToolExport,
  type SharedPdfHandoff,
  type StandaloneToolSlug,
} from './components/StandaloneToolsWorkspace';
import { ToolHub } from './components/ToolHub';
import {
  VisualCanvasWorkspace,
  type CompletedExportFile,
  type VisualToolSlug,
} from './components/VisualCanvasWorkspace';
import {
  registerOpenPdfOnWindowAndWebMcp,
  registerOpenPdfUiBridge,
} from './lib/agentApi';
import {
  canShareExportedFile,
  formatBytes,
  shareExportedFile,
  triggerBrowserDownload,
} from './lib/fileShare';
import {
  collectAllHistoryBlobUrls,
  createInitialHistoryState,
  pushWorkspaceSnapshot,
  reconcileWorkspaceUiState,
  redoWorkspaceHistory,
  revokeBlobUrls,
  undoWorkspaceHistory,
  type HistoryState,
} from './lib/history';
import {
  OPENPDF_TOOLS,
  getToolMeta,
  type OpenPdfToolSlug,
} from './lib/openpdfCatalog';
import {
  buildBaseAssetPath,
  buildToolPath,
  getRuntimeBasePath,
  resolveToolSlugFromUrl,
} from './lib/router';
import { parseUrlDeepLinkParams } from './lib/urlDeepLinks';
import {
  exportSplitWorkspace,
  exportWorkspaceToImages,
  exportWorkspaceToPdf,
  importFilesIntoWorkspace,
  rotateAngle,
} from './lib/pdfEngine';
import { registerLaunchQueueFileConsumer, usePwaStatus } from './lib/pwa';
import { generateSampleFiles } from './lib/sampleFiles';
import { reorderArray } from './lib/touchReorder';
import type {
  ActionToast,
  ExportArtifact,
  ImageExportOptions,
  ImportIssue,
  PdfExportOptions,
  SourceDocument,
  SplitExportOptions,
  StudioMode,
  WorkspacePage,
} from './types/studio';

const ACCEPT_FILE_TYPES =
  '.pdf,.jpg,.jpeg,.jfif,.png,.webp,.gif,.bmp,.tif,.tiff,.svg,.avif,.ico,.heic,.heif,application/pdf,image/*';

const VISUAL_CANVAS_SLUGS = new Set<OpenPdfToolSlug>([
  'crop-pdf',
  'edit-pdf',
  'sign-pdf',
  'redact-pdf',
]);

const GRID_TOOL_SLUGS = new Set<OpenPdfToolSlug>([
  'merge-pdf',
  'split-pdf',
  'organise-pdf',
  'jpg-to-pdf',
  'pdf-to-jpg',
]);

const MODE_TABS: readonly {
  mode: StudioMode;
  slug: OpenPdfToolSlug;
  shortLabel: string;
  fullLabel: string;
}[] = [
  { mode: 'organize', slug: 'organise-pdf', shortLabel: 'Organize', fullLabel: 'Organize & Merge' },
  { mode: 'img2pdf', slug: 'jpg-to-pdf', shortLabel: 'Img → PDF', fullLabel: 'Images to PDF' },
  { mode: 'pdf2img', slug: 'pdf-to-jpg', shortLabel: 'PDF → Img', fullLabel: 'PDF to Images' },
  { mode: 'split', slug: 'split-pdf', shortLabel: 'Split', fullLabel: 'Split & Extract' },
];

const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
  outputName: 'studio-document',
  pageSize: 'a4',
  orientation: 'auto',
  marginPreset: 'small',
  customMarginMm: 12,
  backgroundColor: '#ffffff',
  compression: 'balanced',
  jpegQuality: 0.9,
  pageRangeFilter: '',
  pageNumbersEnabled: false,
  pageNumberTemplate: 'Page {n} of {total}',
  pageNumberPosition: 'bottom-center',
  pageNumberFontSize: 10,
  watermarkText: '',
  watermarkStyle: 'diagonal',
  watermarkOpacity: 0.22,
  watermarkFontSize: 44,
  watermarkColor: '#dc2626',
  metadataTitle: '',
  metadataAuthor: '',
};

const DEFAULT_IMAGE_OPTIONS: ImageExportOptions = {
  outputName: 'exported-pages',
  format: 'jpeg',
  dpi: 150,
  jpegQuality: 0.92,
  backgroundColor: '#ffffff',
  pageRangeFilter: '',
};

const DEFAULT_SPLIT_OPTIONS: SplitExportOptions = {
  outputName: 'split-document',
  strategy: 'custom-ranges',
  rangeExpression: '1',
  mergeRangesIntoSinglePdf: true,
  everyNPages: 1,
};

declare global {
  interface Window {
    __OPENPDF_INITIAL_TOOL__?: string | null;
  }
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved =
      window.localStorage.getItem('openpdf-theme') ||
      window.localStorage.getItem('pdf-studio-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function slugToStudioMode(slug: OpenPdfToolSlug | null): StudioMode {
  if (slug === 'jpg-to-pdf') return 'img2pdf';
  if (slug === 'pdf-to-jpg') return 'pdf2img';
  if (slug === 'split-pdf') return 'split';
  return 'organize';
}

function detectInitialToolSlug(): OpenPdfToolSlug | null {
  if (typeof window === 'undefined') return null;
  const baseUrl = getRuntimeBasePath();
  const resolvedFromUrl = resolveToolSlugFromUrl(
    window.location.pathname,
    window.location.search,
    baseUrl,
  );
  if (resolvedFromUrl) return resolvedFromUrl;
  const injected = window.__OPENPDF_INITIAL_TOOL__;
  if (injected && getToolMeta(injected)) {
    return injected as OpenPdfToolSlug;
  }
  return null;
}

export const App: React.FC = () => {
  const baseUrl = getRuntimeBasePath();
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeToolSlug, setActiveToolSlug] = useState<OpenPdfToolSlug | null>(
    detectInitialToolSlug,
  );
  const [mode, setMode] = useState<StudioMode>(() =>
    slugToStudioMode(detectInitialToolSlug()),
  );
  const [agentModeView, setAgentModeView] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? parseUrlDeepLinkParams(window.location.search).agentMode
      : false,
  );

  const [history, setHistory] = useState<HistoryState>(() => createInitialHistoryState());
  const historyRef = useRef<HistoryState>(history);
  historyRef.current = history;

  const pages = history.present.pages;
  const documents = history.present.documents;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [previewPageId, setPreviewPageId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherFilter, setSwitcherFilter] = useState('');

  const pwa = usePwaStatus({ baseUrl });

  const [pdfOptions, setPdfOptions] = useState<PdfExportOptions>(DEFAULT_PDF_OPTIONS);
  const [imageOptions, setImageOptions] = useState<ImageExportOptions>(DEFAULT_IMAGE_OPTIONS);
  const [splitOptions, setSplitOptions] = useState<SplitExportOptions>(DEFAULT_SPLIT_OPTIONS);

  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<ExportArtifact | null>(null);
  const [toast, setToast] = useState<ActionToast | null>(null);
  const [isViewportDragOver, setIsViewportDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const importingRef = useRef(false);
  const exportingRef = useRef(false);

  const initialHubQuery = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q')?.trim() ?? '';
  }, []);

  // Sync theme class + <meta name="theme-color">
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.dataset.theme = 'dark';
    } else {
      root.classList.remove('dark');
      root.dataset.theme = 'light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b0f19' : '#f8fafc');
    }
    try {
      window.localStorage.setItem('openpdf-theme', theme);
      window.localStorage.setItem('pdf-studio-theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const navigateToTool = useCallback(
    (nextSlug: OpenPdfToolSlug | null) => {
      setActiveToolSlug(nextSlug);
      setExportError(null);
      setLastExport(null);
      setMobileSheetOpen(false);
      setSwitcherOpen(false);
      setSwitcherFilter('');
      if (nextSlug && GRID_TOOL_SLUGS.has(nextSlug)) {
        setMode(slugToStudioMode(nextSlug));
      }
      if (typeof window !== 'undefined') {
        const nextPath = buildToolPath(nextSlug, baseUrl);
        if (window.location.pathname !== nextPath) {
          try {
            window.history.pushState({ tool: nextSlug }, '', nextPath);
          } catch {
            // ignore
          }
        }
        if (!/jsdom/i.test(navigator.userAgent)) {
          try {
            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
          } catch {
            // ignore
          }
        }
      }
    },
    [baseUrl],
  );

  // Sync document.title &popstate
  useEffect(() => {
    const meta = activeToolSlug ? getToolMeta(activeToolSlug) ?? null : null;
    document.title = meta
      ? meta.seoTitle
      : 'OpenPDF — Free Online PDF Tools • No Limits, No Sign-Up, 100% Private';
  }, [activeToolSlug]);

  useEffect(() => {
    const onPopState = () => {
      const resolved = resolveToolSlugFromUrl(
        window.location.pathname,
        window.location.search,
        baseUrl,
      );
      setActiveToolSlug(resolved);
      setAgentModeView(parseUrlDeepLinkParams(window.location.search).agentMode);
      if (resolved && GRID_TOOL_SLUGS.has(resolved)) {
        setMode(slugToStudioMode(resolved));
      }
      setMobileSheetOpen(false);
      setSwitcherOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [baseUrl]);

  // Apply URL deep-link options (?dpi, ?format, ?ranges, ?pageSize, ?watermark, ?output, ?mode=agent) & canonicalize SPA alias paths
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const deep = parseUrlDeepLinkParams(window.location.search);
    setAgentModeView(deep.agentMode);
    if (deep.level === 'extreme') {
      setPdfOptions((prev) => ({ ...prev, compression: 'compact' }));
    } else if (deep.level === 'lossless') {
      setPdfOptions((prev) => ({ ...prev, compression: 'lossless' }));
    }
    if (deep.pageSize) {
      setPdfOptions((prev) => ({ ...prev, pageSize: deep.pageSize! }));
    }
    if (deep.watermarkText) {
      setPdfOptions((prev) => ({ ...prev, watermarkText: deep.watermarkText! }));
    }
    if (deep.dpi) {
      setImageOptions((prev) => ({ ...prev, dpi: deep.dpi! }));
    }
    if (deep.imageFormat) {
      setImageOptions((prev) => ({ ...prev, format: deep.imageFormat! }));
    }
    if (deep.ranges) {
      setSplitOptions((prev) => ({ ...prev, rangeExpression: deep.ranges! }));
      setPdfOptions((prev) => ({ ...prev, pageRangeFilter: deep.ranges! }));
      setImageOptions((prev) => ({ ...prev, pageRangeFilter: deep.ranges! }));
    }
    if (deep.outputName) {
      setPdfOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
      setImageOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
      setSplitOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
    }

    if (activeToolSlug) {
      const canonicalPath = buildToolPath(activeToolSlug, baseUrl);
      if (window.location.pathname !== canonicalPath) {
        const cleanedParams = new URLSearchParams(window.location.search);
        cleanedParams.delete('tool');
        const nextSearch = cleanedParams.toString();
        try {
          window.history.replaceState(
            { tool: activeToolSlug },
            '',
            `${canonicalPath}${nextSearch ? `?${nextSearch}` : ''}`,
          );
        } catch {
          // ignore
        }
      }
    }
  }, [activeToolSlug, baseUrl]);

  // Lock body scroll when mobile sheet, lightbox, or switcher is open
  useEffect(() => {
    if (!mobileSheetOpen && !previewPageId && !switcherOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileSheetOpen, previewPageId, switcherOpen]);

  // Close mobile bottom sheet on >= 1024px resize
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024 && mobileSheetOpen) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileSheetOpen]);

  useEffect(() => {
    return () => {
      revokeBlobUrls(collectAllHistoryBlobUrls(historyRef.current));
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((nextToast: ActionToast) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(nextToast);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 5500);
  }, []);

  const commitWorkspaceChange = useCallback(
    (
      label: string,
      nextPages: WorkspacePage[],
      nextDocs: SourceDocument[],
      toastSpec?: { message: string; canUndo?: boolean },
    ) => {
      const transition = pushWorkspaceSnapshot(historyRef.current, {
        label,
        pages: nextPages,
        documents: nextDocs,
      });
      historyRef.current = transition.nextState;
      setHistory(transition.nextState);
      revokeBlobUrls(transition.evictedBlobUrls);

      const reconciled = reconcileWorkspaceUiState(nextPages, selectedIds, previewPageId);
      setSelectedIds(reconciled.selectedIds);
      setPreviewPageId(reconciled.previewPageId);

      if (toastSpec) {
        showToast({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          message: toastSpec.message,
          kind: 'info',
          canUndo: Boolean(toastSpec.canUndo),
        });
      }
    },
    [previewPageId, selectedIds, showToast],
  );

  const handleUndo = useCallback(() => {
    const current = historyRef.current;
    if (current.past.length === 0) return;
    const undoneLabel = current.present.label;
    const nextState = undoWorkspaceHistory(current);
    historyRef.current = nextState;
    setHistory(nextState);
    const reconciled = reconcileWorkspaceUiState(
      nextState.present.pages,
      selectedIds,
      previewPageId,
    );
    setSelectedIds(reconciled.selectedIds);
    setPreviewPageId(reconciled.previewPageId);
    showToast({ id: `undo-${Date.now()}`, message: `Undid: ${undoneLabel}`, kind: 'info', canUndo: false });
  }, [previewPageId, selectedIds, showToast]);

  const handleRedo = useCallback(() => {
    const current = historyRef.current;
    if (current.future.length === 0) return;
    const redoneLabel = current.future[0].label;
    const nextState = redoWorkspaceHistory(current);
    historyRef.current = nextState;
    setHistory(nextState);
    const reconciled = reconcileWorkspaceUiState(
      nextState.present.pages,
      selectedIds,
      previewPageId,
    );
    setSelectedIds(reconciled.selectedIds);
    setPreviewPageId(reconciled.previewPageId);
    showToast({ id: `redo-${Date.now()}`, message: `Redid: ${redoneLabel}`, kind: 'info', canUndo: false });
  }, [previewPageId, selectedIds, showToast]);

  const gridShortcutsActive =
    (activeToolSlug === null && pages.length > 0) ||
    (activeToolSlug !== null && GRID_TOOL_SLUGS.has(activeToolSlug));

  useEffect(() => {
    if (!gridShortcutsActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          if (historyRef.current.future.length > 0) {
            e.preventDefault();
            handleRedo();
          }
        } else if (historyRef.current.past.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === 'y') {
        if (historyRef.current.future.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gridShortcutsActive, handleRedo, handleUndo]);

  const handleFilesSelected = useCallback(
    async (incoming: FileList | File[], options?: { silent?: boolean }) => {
      const fileArray = Array.from(incoming);
      if (fileArray.length === 0) return;

      importingRef.current = true;
      setIsImporting(true);
      setExportError(null);
      setLastExport(null);
      setProgressText('Reading files locally…');

      try {
        const result = await importFilesIntoWorkspace(fileArray, {
          onProgress: (done, total) => {
            setProgressText(`Imported ${done} of ${total} file(s)…`);
          },
        });

        if (result.issues.length > 0) {
          setIssues((prev) => [...result.issues, ...prev].slice(0, 6));
        } else if (result.pages.length > 0 && !options?.silent) {
          setIssues([]);
        }

        if (result.pages.length > 0) {
          const mergedDocs = [...historyRef.current.present.documents, ...result.documents];
          const mergedPages = [...historyRef.current.present.pages, ...result.pages];
          if (activeToolSlug === null) {
            const allImages = mergedDocs.every((d) => d.format !== 'pdf');
            navigateToTool(allImages ? 'jpg-to-pdf' : 'organise-pdf');
          }
          commitWorkspaceChange(
            `Added ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}`,
            mergedPages,
            mergedDocs,
            options?.silent
              ? undefined
              : {
                  message: `Imported ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'} locally`,
                  canUndo: true,
                },
          );
        }
      } finally {
        importingRef.current = false;
        setIsImporting(false);
        setProgressText(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [activeToolSlug, commitWorkspaceChange, navigateToTool],
  );

  const handleLoadSampleFiles = useCallback(async () => {
    if (isImporting || importingRef.current) return;
    importingRef.current = true;
    try {
      const samples = await generateSampleFiles();
      await handleFilesSelected(samples);
    } finally {
      importingRef.current = false;
    }
  }, [handleFilesSelected, isImporting]);

  useEffect(() => {
    registerLaunchQueueFileConsumer(async (launchedFiles) => {
      await handleFilesSelected(launchedFiles);
    });
  }, [handleFilesSelected]);

  // Auto-load ?sample=1 across Hub, Grid, Standalone, and Visual Canvas tools
  const sampleLoadedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const flag = new URLSearchParams(window.location.search).get('sample')?.toLowerCase();
    if (flag !== '1' && flag !== 'true' && flag !== 'yes') return;
    if (
      activeToolSlug === 'pdf-scanner' ||
      activeToolSlug === 'compare-pdf' ||
      activeToolSlug === 'html-to-pdf'
    ) {
      return;
    }
    const key = activeToolSlug ?? 'hub';
    if (sampleLoadedKeyRef.current !== key && pages.length === 0) {
      sampleLoadedKeyRef.current = key;
      void handleLoadSampleFiles();
    }
  }, [activeToolSlug, handleLoadSampleFiles, pages.length]);

  const handleSyncSharedPdf = useCallback(
    async (file: File) => {
      if (documents.some((d) => d.format === 'pdf' && d.name === file.name)) return;
      await handleFilesSelected([file], { silent: true });
    },
    [documents, handleFilesSelected],
  );

  const sharedFirstPdf = useMemo<SharedPdfHandoff | null>(() => {
    const found = documents.find((d) => d.format === 'pdf');
    return found ? { id: found.id, name: found.name, bytes: found.bytes } : null;
  }, [documents]);

  const handleVisualExportComplete = useCallback((completed: CompletedExportFile) => {
    const blob = new Blob([completed.bytes.slice()], { type: completed.mimeType });
    setLastExport({
      blob,
      filename: completed.filename,
      mimeType: completed.mimeType,
      sizeBytes: completed.bytes.byteLength,
      itemCount: 1,
      createdAtMs: Date.now(),
      summary: completed.detail ?? 'Processed locally',
    });
    triggerBrowserDownload(blob, completed.filename);
  }, []);

  const handleStandaloneExportComplete = useCallback((completed: CompletedToolExport) => {
    const blob = new Blob([completed.bytes.slice()], { type: completed.mimeType });
    setLastExport({
      blob,
      filename: completed.filename,
      mimeType: completed.mimeType,
      sizeBytes: completed.bytes.byteLength,
      itemCount: 1,
      createdAtMs: Date.now(),
      summary: completed.summary,
    });
    triggerBrowserDownload(blob, completed.filename);
  }, []);

  const openFilePicker = useCallback((targetMode?: StudioMode) => {
    if (targetMode) {
      setMode(targetMode);
    }
    fileInputRef.current?.click();
  }, []);

  const handleReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const reordered = reorderArray(pages, fromIndex, toIndex);
      commitWorkspaceChange(
        `Moved page ${fromIndex + 1} to ${toIndex + 1}`,
        reordered,
        documents,
      );
    },
    [commitWorkspaceChange, documents, pages],
  );

  const handleRotatePage = useCallback(
    (id: string, delta: 90 | -90) => {
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const nextPages = pages.map((p) =>
        p.id === id ? { ...p, rotation: rotateAngle(p.rotation, delta) } : p,
      );
      commitWorkspaceChange(`Rotated page ${idx + 1}`, nextPages, documents);
    },
    [commitWorkspaceChange, documents, pages],
  );

  const handleRotateSelectedOrAll = useCallback(() => {
    if (pages.length === 0) return;
    const hasSelection = selectedIds.size > 0;
    const nextPages = pages.map((p) =>
      !hasSelection || selectedIds.has(p.id)
        ? { ...p, rotation: rotateAngle(p.rotation, 90) }
        : p,
    );
    commitWorkspaceChange(
      hasSelection ? `Rotated ${selectedIds.size} selected pages` : 'Rotated all pages',
      nextPages,
      documents,
    );
  }, [commitWorkspaceChange, documents, pages, selectedIds]);

  const handleDuplicatePage = useCallback(
    (id: string) => {
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const source = pages[idx];
      const clone: WorkspacePage = {
        ...source,
        id: `${source.id}-copy-${Date.now().toString(36)}`,
      };
      const nextPages = [...pages.slice(0, idx + 1), clone, ...pages.slice(idx + 1)];
      commitWorkspaceChange(`Duplicated page ${idx + 1}`, nextPages, documents);
    },
    [commitWorkspaceChange, documents, pages],
  );

  const handleInsertBlankAfter = useCallback(
    async (afterIndex: number) => {
      const blankDoc = await PDFDocument.create();
      const addedBlank = blankDoc.addPage([595.28, 841.89]);
      addedBlank.drawRectangle({
        x: 0,
        y: 0,
        width: 595.28,
        height: 841.89,
        color: rgb(1, 1, 1),
      });
      const raw = await blankDoc.save();
      const copy = new Uint8Array(raw.byteLength);
      copy.set(raw);
      const docId = `blank_doc_${Date.now().toString(36)}`;
      const blankThumb =
        'data:image/svg+xml;utf8,' +
        encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="210" height="297" viewBox="0 0 210 297"><rect width="210" height="297" fill="#ffffff" stroke="#e2e8f0" stroke-width="4"/><text x="105" y="152" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="14" font-weight="700">BLANK PAGE</text></svg>',
        );
      const sourceDoc: SourceDocument = {
        id: docId,
        name: 'Blank-Page.pdf',
        format: 'pdf',
        sizeBytes: copy.byteLength,
        pageCount: 1,
        bytes: copy,
      };
      const blankPage: WorkspacePage = {
        id: `blank_page_${Date.now().toString(36)}`,
        docId,
        sourceName: 'Blank Page (A4)',
        sourceFormat: 'pdf',
        sourcePageIndex: 0,
        width: 595,
        height: 842,
        rotation: 0,
        thumbnailUrl: blankThumb,
      };
      const insertPos = Math.min(pages.length, Math.max(0, afterIndex + 1));
      const nextPages = [...pages.slice(0, insertPos), blankPage, ...pages.slice(insertPos)];
      const nextDocs = [...documents, sourceDoc];
      commitWorkspaceChange(`Inserted blank page at #${insertPos + 1}`, nextPages, nextDocs, {
        message: `Inserted blank A4 page at #${insertPos + 1}`,
        canUndo: true,
      });
    },
    [commitWorkspaceChange, documents, pages],
  );

  const splitChunkLabels = useMemo(() => {
    const map = new Map<number, { label: string; included: boolean; groupIndex: number }>();
    if (mode !== 'split' || pages.length === 0) return map;
    if (splitOptions.strategy === 'every-n') {
      const step = Math.max(1, splitOptions.everyNPages || 1);
      for (let i = 0; i < pages.length; i++) {
        const g = Math.floor(i / step);
        map.set(i, { label: `Split PDF #${g + 1}`, included: true, groupIndex: g });
      }
    } else if (splitOptions.strategy === 'burst') {
      for (let i = 0; i < pages.length; i++) {
        map.set(i, { label: `File #${i + 1}`, included: true, groupIndex: i });
      }
    } else if (splitOptions.strategy === 'custom-ranges') {
      const segments = splitOptions.rangeExpression
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      segments.forEach((seg, sIdx) => {
        const parsed = parsePageRangeExpression(seg, pages.length);
        if (parsed.valid && parsed.parsed) {
          for (const pIdx of parsed.parsed.indices) {
            if (!map.has(pIdx)) {
              map.set(pIdx, { label: `Split PDF #${sIdx + 1}`, included: true, groupIndex: sIdx });
            }
          }
        }
      });
      for (let i = 0; i < pages.length; i++) {
        if (!map.has(i)) {
          map.set(i, { label: 'Excluded', included: false, groupIndex: -1 });
        }
      }
    }
    return map;
  }, [mode, pages.length, splitOptions]);

  const handleDeletePage = useCallback(
    (id: string) => {
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const removed = pages[idx];
      const nextPages = pages.filter((p) => p.id !== id);
      commitWorkspaceChange(`Deleted page ${idx + 1}`, nextPages, documents, {
        message: `Removed "${removed.sourceName}" (page ${idx + 1})`,
        canUndo: true,
      });
    },
    [commitWorkspaceChange, documents, pages],
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    const nextPages = pages.filter((p) => !selectedIds.has(p.id));
    commitWorkspaceChange(
      `Deleted ${count} selected ${count === 1 ? 'page' : 'pages'}`,
      nextPages,
      documents,
      {
        message: `Removed ${count} selected ${count === 1 ? 'page' : 'pages'}`,
        canUndo: true,
      },
    );
  }, [commitWorkspaceChange, documents, pages, selectedIds]);

  const handleClearWorkspace = useCallback(() => {
    if (pages.length === 0) return;
    const count = pages.length;
    setLastExport(null);
    setMobileSheetOpen(false);
    commitWorkspaceChange('Cleared workspace', [], [], {
      message: `Cleared ${count} ${count === 1 ? 'page' : 'pages'} from workspace`,
      canUndo: true,
    });
  }, [commitWorkspaceChange, pages.length]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleExport = useCallback(async () => {
    if (pages.length === 0 || isExporting || exportingRef.current) return;
    exportingRef.current = true;
    setIsExporting(true);
    setExportError(null);
    setProgressText('Synthesizing output locally…');

    try {
      let artifact: ExportArtifact;
      if (mode === 'pdf2img') {
        artifact = await exportWorkspaceToImages(pages, documents, imageOptions, (done, total) =>
          setProgressText(`Rendered ${done} of ${total} images…`),
        );
      } else if (mode === 'split') {
        artifact = await exportSplitWorkspace(
          pages,
          documents,
          selectedIds,
          splitOptions,
          pdfOptions,
          (done, total) => setProgressText(`Built ${done} of ${total} PDF parts…`),
        );
      } else {
        artifact = await exportWorkspaceToPdf(pages, documents, pdfOptions, (done, total) =>
          setProgressText(`Embedded ${done} of ${total} pages…`),
        );
      }

      setLastExport(artifact);
      setMobileSheetOpen(false);
      triggerBrowserDownload(artifact.blob, artifact.filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to synthesize output.',
      );
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
      setProgressText(null);
    }
  }, [documents, imageOptions, isExporting, mode, pages, pdfOptions, selectedIds, splitOptions]);

  const handleShareLastExport = useCallback(async () => {
    if (!lastExport) return;
    const outcome = await shareExportedFile(
      lastExport.blob,
      lastExport.filename,
      lastExport.mimeType,
    );
    if (outcome === 'unsupported') {
      triggerBrowserDownload(lastExport.blob, lastExport.filename);
    }
  }, [lastExport]);

  // Register window.openpdf & WebMCP
  const stateBridgeRef = useRef({
    activeToolSlug,
    isBusy: isImporting || isExporting,
    pageCount: pages.length,
    lastExportFilename: lastExport?.filename ?? null,
    navigateToTool,
    handleLoadSampleFiles,
  });
  stateBridgeRef.current = {
    activeToolSlug,
    isBusy: isImporting || isExporting,
    pageCount: pages.length,
    lastExportFilename: lastExport?.filename ?? null,
    navigateToTool,
    handleLoadSampleFiles,
  };

  useEffect(() => {
    registerOpenPdfOnWindowAndWebMcp();
    registerOpenPdfUiBridge({
      openTool: (slug) => stateBridgeRef.current.navigateToTool(slug),
      loadSample: async (slug) => {
        if (slug !== undefined) {
          stateBridgeRef.current.navigateToTool(slug);
        }
        await stateBridgeRef.current.handleLoadSampleFiles();
        return {
          ok: true,
          tool: stateBridgeRef.current.activeToolSlug ?? 'organise-pdf',
          pageCount: historyRef.current.present.pages.length,
        };
      },
      getState: () => ({
        activeTool: stateBridgeRef.current.activeToolSlug,
        status: stateBridgeRef.current.isBusy
          ? 'busy'
          : stateBridgeRef.current.lastExportFilename
            ? 'ready'
            : 'idle',
        pageCount: stateBridgeRef.current.pageCount,
        lastExportFilename: stateBridgeRef.current.lastExportFilename,
      }),
    });
    return () => registerOpenPdfUiBridge(null);
  }, []);

  const activeToolMeta = activeToolSlug ? getToolMeta(activeToolSlug) ?? null : null;
  const isGridToolActive = activeToolSlug !== null && GRID_TOOL_SLUGS.has(activeToolSlug);
  const isVisualCanvasActive = activeToolSlug !== null && VISUAL_CANVAS_SLUGS.has(activeToolSlug);
  const isStandaloneToolActive =
    activeToolSlug !== null &&
    !GRID_TOOL_SLUGS.has(activeToolSlug) &&
    !VISUAL_CANVAS_SLUGS.has(activeToolSlug);
  const showGridStudio =
    (activeToolSlug === null && pages.length > 0) || isGridToolActive;

  const activeModeTab = MODE_TABS.find((t) => t.mode === mode) ?? MODE_TABS[0];
  const fullExportLabel =
    mode === 'pdf2img'
      ? `Export ${pages.length} ${pages.length === 1 ? 'Image' : 'Images'}`
      : mode === 'split'
        ? 'Split PDF'
        : `Export PDF (${pages.length})`;
  const shortExportLabel =
    mode === 'pdf2img' ? 'Export Images' : mode === 'split' ? 'Split PDF' : 'Export PDF';
  const mobilePresetBadge =
    mode === 'pdf2img'
      ? `${imageOptions.format.toUpperCase()} · ${imageOptions.dpi} DPI`
      : mode === 'split'
        ? splitOptions.strategy === 'burst'
          ? 'Burst All'
          : 'Ranges'
        : pdfOptions.pageSize.toUpperCase();

  const canNativeShareLastExport = useMemo(
    () =>
      lastExport
        ? canShareExportedFile(lastExport.blob, lastExport.filename, lastExport.mimeType)
        : false,
    [lastExport],
  );

  const hubHref = buildToolPath(null, baseUrl);
  const filteredSwitcherTools = useMemo(() => {
    const q = switcherFilter.trim().toLowerCase();
    if (!q) return OPENPDF_TOOLS;
    return OPENPDF_TOOLS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.includes(q)),
    );
  }, [switcherFilter]);

  return (
    <div
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsViewportDragOver(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsViewportDragOver(false);
      }}
      onDropCapture={() => {
        dragDepthRef.current = 0;
        setIsViewportDragOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setIsViewportDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          void handleFilesSelected(e.dataTransfer.files);
        }
      }}
      className="app-shell flex flex-col text-slate-900 transition-colors dark:text-slate-100"
    >
      <input
        ref={fileInputRef}
        data-testid="studio-file-input"
        data-agent-input={!isStandaloneToolActive && !isVisualCanvasActive ? 'file' : undefined}
        type="file"
        multiple
        accept={ACCEPT_FILE_TYPES}
        onChange={(e) => {
          if (e.target.files) void handleFilesSelected(e.target.files);
        }}
        className="sr-only"
      />

      {/* Ultra-Clean Sticky Glass Header (Zero Agents button, Zero clutter!) */}
      <header
        data-testid="studio-header"
        className="safe-header app-chrome-noselect sticky top-0 z-30 border-b border-slate-200/60 bg-white/80 backdrop-blur-xl dark:border-slate-800/60 dark:bg-[#0b0f19]/80"
      >
        <div className="studio-header-inner mx-auto flex h-13 max-w-6xl items-center justify-between gap-1 sm:gap-2">
          {/* Left: Sleek OpenPDF Mark + Subtle Breadcrumb / Tool Switcher */}
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <a
              href={hubHref}
              data-testid="brand-home-link"
              aria-label={activeToolMeta ? 'All Tools — Back to OpenPDF Home' : 'OpenPDF Home'}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  navigateToTool(null);
                }
              }}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-slate-100/80 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none lg:min-h-9 lg:min-w-0 dark:hover:bg-slate-800/70"
            >
              <span
                className={`${
                  activeToolMeta ? 'hidden sm:flex' : 'hidden min-[350px]:flex'
                } h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-white dark:text-slate-950`}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span
                data-testid="brand-title"
                className="text-[15px] font-semibold tracking-tight whitespace-nowrap text-slate-900 dark:text-white"
              >
                OpenPDF
              </span>
            </a>

            {activeToolMeta ? (
              <>
                <span
                  aria-hidden="true"
                  className="text-sm font-light text-slate-300 select-none dark:text-slate-700"
                >
                  /
                </span>
                <button
                  type="button"
                  data-testid="btn-quick-tool-switcher"
                  onClick={() => setSwitcherOpen(true)}
                  aria-expanded={switcherOpen}
                  aria-haspopup="dialog"
                  aria-label={`Switch tool, current: ${activeToolMeta.name}`}
                  className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-lg px-1.5 py-1 text-sm font-medium text-slate-600 transition hover:bg-slate-100/90 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:outline-none sm:px-2 lg:min-h-9 lg:min-w-0 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white"
                >
                  <span className="max-w-[66px] truncate min-[360px]:max-w-[115px] sm:hidden">
                    {activeToolMeta.shortLabel}
                  </span>
                  <span className="hidden max-w-[220px] truncate sm:inline">
                    {activeToolMeta.name}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              </>
            ) : null}
          </div>

          {/* Right: Minimal Icon-First Controls (Undo/Redo only inside history workspace!) */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            {showGridStudio ? (
              <>
                <button
                  type="button"
                  data-testid="undo-button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  aria-label="Undo"
                  title="Undo (Cmd/Ctrl+Z)"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 lg:h-9 lg:min-h-9 lg:w-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="redo-button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  aria-label="Redo"
                  title="Redo (Cmd/Ctrl+Shift+Z)"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-30 max-[359px]:hidden lg:h-9 lg:min-h-9 lg:w-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <Redo2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </>
            ) : null}

            {!pwa.isStandalone && (
              <button
                type="button"
                data-testid="install-app-button"
                onClick={() => setInstallModalOpen(true)}
                aria-label="Install OpenPDF App"
                title="Install OpenPDF"
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:px-2.5 lg:h-9 lg:min-h-9 lg:min-w-0 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}

            <button
              type="button"
              data-testid="theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 lg:h-9 lg:min-h-9 lg:w-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Quick Tool Switcher Sheet / Dialog */}
      {switcherOpen ? (
        <div
          data-testid="quick-tool-switcher-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Switch OpenPDF Tool"
          onClick={() => setSwitcherOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-sm sm:items-start sm:pt-16 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="safe-sheet-bottom flex max-h-[82dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-slate-200/80 bg-white shadow-2xl sm:rounded-2xl dark:border-slate-800 dark:bg-[#111624]"
          >
            <div className="flex min-w-0 items-center gap-2 border-b border-slate-100 px-3 py-2.5 sm:gap-2.5 sm:px-4 sm:py-3 dark:border-slate-800/80">
              <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={switcherFilter}
                onChange={(e) => setSwitcherFilter(e.target.value)}
                placeholder="Jump to any tool…"
                aria-label="Filter OpenPDF tools"
                className="min-h-11 min-w-0 flex-1 bg-transparent text-base text-slate-900 placeholder:text-slate-400 focus:outline-none sm:min-h-9 sm:text-sm dark:text-white"
              />
              <a
                href={hubHref}
                data-testid="switcher-all-tools"
                aria-label="All Tools"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    navigateToTool(null);
                  }
                }}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-700 transition hover:bg-slate-100 lg:min-h-8 lg:min-w-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="max-[359px]:sr-only">All Tools</span>
              </a>
              <button
                type="button"
                data-testid="btn-close-switcher"
                onClick={() => setSwitcherOpen(false)}
                aria-label="Close tool switcher"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 lg:h-8 lg:min-h-8 lg:w-8 lg:min-w-8 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid flex-1 grid-cols-2 gap-1.5 overflow-y-auto p-3 sm:grid-cols-3 sm:p-4">
              {filteredSwitcherTools.map((tool) => {
                const selected = tool.slug === activeToolSlug;
                return (
                  <a
                    key={tool.slug}
                    href={buildToolPath(tool.slug, baseUrl)}
                    data-testid={
                      isVisualCanvasActive && VISUAL_CANVAS_SLUGS.has(tool.slug)
                        ? `modal-switcher-tool-${tool.slug}`
                        : `switcher-tool-${tool.slug}`
                    }
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateToTool(tool.slug);
                      }
                    }}
                    className={`flex min-h-12 flex-col justify-center rounded-xl border px-3 py-2.5 transition ${
                      selected
                        ? 'border-slate-900 bg-slate-900/[0.04] dark:border-white dark:bg-white/[0.08]'
                        : 'border-transparent hover:border-slate-200/80 hover:bg-slate-50 dark:hover:border-slate-800 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {tool.name}
                    </span>
                    <span className="mt-0.5 line-clamp-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {tool.shortLabel}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Content Container (Zero <footer> anywhere!) */}
      <main
        id="main-content"
        data-agent-workspace="openpdf"
        data-agent-ready="true"
        data-agent-tool={activeToolSlug ?? 'hub'}
        data-agent-status={isImporting || isExporting ? 'busy' : lastExport ? 'ready' : 'idle'}
        data-agent-page-count={pages.length}
        className="safe-main-x workspace-scroll-clearance mx-auto w-full max-w-6xl flex-1 pt-5 sm:pt-7"
      >
        {agentModeView && (
          <section
            data-testid="agent-mode-view"
            aria-label="OpenPDF Agent Mode Reference"
            className="mb-4 rounded-2xl border border-indigo-200/80 bg-white/95 p-4 shadow-2xs dark:border-indigo-800/70 dark:bg-slate-900/90"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900 sm:text-sm dark:text-white">
                OpenPDF Agent Mode (<code>?mode=agent</code>) — 17 Client-Side Tools Ready
              </h2>
              <div className="flex flex-wrap gap-2.5 font-mono text-xs text-indigo-700 dark:text-indigo-300">
                <a href={buildBaseAssetPath('llms.txt', baseUrl)} className="underline">
                  {buildBaseAssetPath('llms.txt', baseUrl)}
                </a>
                <a href={buildBaseAssetPath('llms-full.txt', baseUrl)} className="underline">
                  {buildBaseAssetPath('llms-full.txt', baseUrl)}
                </a>
                <a href={buildBaseAssetPath('agent-tools.json', baseUrl)} className="underline">
                  {buildBaseAssetPath('agent-tools.json', baseUrl)}
                </a>
                <a href={buildBaseAssetPath('openapi.json', baseUrl)} className="underline">
                  {buildBaseAssetPath('openapi.json', baseUrl)}
                </a>
              </div>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
              Invoke <code>await window.openpdf.run(toolSlug, params)</code> or{' '}
              <code>await window.openpdf.inspectPdf(bytes)</code> directly in browser memory (zero uploads), or use WebMCP (<code>navigator.modelContext</code>).
            </p>
          </section>
        )}

        {!pwa.isOnline && (
          <div
            role="status"
            aria-live="polite"
            data-testid="offline-mode-pill"
            className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/45 dark:text-amber-200"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Offline Mode • All 17 tools work without internet</span>
          </div>
        )}

        {progressText && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-white/90 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-200"
          >
            <span className="h-2 w-2 animate-ping rounded-full bg-indigo-500" />
            <span>{progressText}</span>
          </div>
        )}

        {(issues.length > 0 || exportError) && (
          <div className="mb-4 space-y-2.5" role="alert" data-testid="error-banner-region">
            {exportError && (
              <div
                data-testid="export-error-alert"
                className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 text-sm text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-100"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">Export Check</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-rose-800 dark:text-rose-200">{exportError}</p>
                  </div>
                </div>
                <button type="button" onClick={() => setExportError(null)} aria-label="Dismiss export error" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-100 lg:h-8 lg:min-h-8 lg:w-8 lg:min-w-8 dark:text-rose-300">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {issues.map((issue) => (
              <div
                key={issue.id}
                data-testid="import-error-alert"
                data-error-code={issue.code}
                className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/90 p-3.5 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-100"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{issue.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">{issue.message}</p>
                    {issue.cliHint && (
                      <code className="mt-2 block overflow-x-auto rounded-lg bg-amber-900/10 px-2.5 py-1.5 font-mono text-[11px] text-amber-950 dark:bg-black/35 dark:text-amber-200">
                        {issue.cliHint}
                      </code>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIssues((prev) => prev.filter((item) => item.id !== issue.id))}
                  aria-label={`Dismiss notice for ${issue.filename}`}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-amber-800 hover:bg-amber-200/60 lg:h-8 lg:min-h-8 lg:w-8 lg:min-w-8 dark:text-amber-200"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {lastExport && (
          <div
            data-testid="export-ready-banner"
            data-agent-result="export-ready"
            data-agent-filename={lastExport.filename}
            className="mb-4 flex flex-col gap-3 rounded-2xl border border-emerald-200/85 bg-emerald-50/85 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/40 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                  Ready: {lastExport.filename}
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  {lastExport.summary} · {formatBytes(lastExport.sizeBytes)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canNativeShareLastExport && (
                <button
                  type="button"
                  data-testid="export-share-button"
                  onClick={handleShareLastExport}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-emerald-700 lg:min-h-10"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Share / Save</span>
                </button>
              )}

              <button
                type="button"
                data-testid="export-download-again"
                onClick={() => triggerBrowserDownload(lastExport.blob, lastExport.filename)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-emerald-300/80 bg-white px-3.5 py-2 text-xs font-medium text-emerald-900 transition hover:bg-emerald-100 lg:min-h-10 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Again</span>
              </button>

              <button
                type="button"
                onClick={() => setLastExport(null)}
                aria-label="Dismiss export banner"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-emerald-700 hover:bg-emerald-200/50 lg:h-10 lg:min-h-10 lg:w-10 lg:min-w-10 dark:text-emerald-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <ErrorBoundary
          resetKey={activeToolSlug ?? 'hub'}
          onReset={() => {
            setExportError(null);
            setIssues([]);
            setLastExport(null);
            setPreviewPageId(null);
            setSelectedIds(new Set());
            setMobileSheetOpen(false);
            setHistory(createInitialHistoryState());
            navigateToTool(null);
          }}
        >
        {/* VIEW 1: ALL-TOOLS HOME HUB */}
        {activeToolSlug === null && pages.length === 0 && (
          <ToolHub
            baseUrl={baseUrl}
            initialQuery={initialHubQuery}
            onSelectTool={(slug) => navigateToTool(slug)}
            onChooseFiles={() => openFilePicker()}
            onLoadSamples={handleLoadSampleFiles}
            isBusy={isImporting}
          />
        )}

        {/* VIEW 2A: VISUAL CANVAS STUDIO (Crop, Edit, Sign, Redact) */}
        {isVisualCanvasActive && activeToolSlug && (
          <div className="space-y-4">
            <div className="flex justify-center">
              <nav
                aria-label="Canvas studio tools"
                data-testid="canvas-tool-switcher"
                className="inline-flex max-w-full items-center gap-0.5 rounded-full border border-slate-200/75 bg-slate-100/80 p-1 dark:border-slate-800/80 dark:bg-slate-900/80"
              >
                {(
                  [
                    { slug: 'edit-pdf', short: 'Edit', full: 'Edit PDF' },
                    { slug: 'sign-pdf', short: 'Sign', full: 'Sign PDF' },
                    { slug: 'crop-pdf', short: 'Crop', full: 'Crop PDF' },
                    { slug: 'redact-pdf', short: 'Redact', full: 'Redact PDF' },
                  ] as const
                ).map((item) => {
                  const active = activeToolSlug === item.slug;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      data-testid={`switcher-tool-${item.slug}`}
                      aria-pressed={active}
                      onClick={() => navigateToTool(item.slug)}
                      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition lg:min-h-8 lg:min-w-0 lg:px-3 lg:py-1 ${
                        active
                          ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      <span className="sm:hidden">{item.short}</span>
                      <span className="hidden sm:inline">{item.full}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <VisualCanvasWorkspace
              toolSlug={activeToolSlug as VisualToolSlug}
              initialPdf={sharedFirstPdf}
              onSyncSharedPdf={handleSyncSharedPdf}
              onExportComplete={handleVisualExportComplete}
              onToast={(type, title, detail) => {
                if (type === 'error') {
                  setExportError(detail ? `${title}: ${detail}` : title);
                } else if (type === 'success') {
                  setExportError(null);
                }
              }}
            />
          </div>
        )}

        {/* VIEW 2B: STANDALONE SPECIALIZED TOOLS */}
        {isStandaloneToolActive && activeToolSlug && (
          <StandaloneToolsWorkspace
            toolSlug={activeToolSlug as StandaloneToolSlug}
            initialPdf={sharedFirstPdf}
            sharedWorkspacePageCount={pages.length}
            onSyncSharedPdf={handleSyncSharedPdf}
            onExportComplete={handleStandaloneExportComplete}
            onError={(msg) => setExportError(msg ? msg : null)}
          />
        )}

        {/* VIEW 3: PAGE GRID STUDIO (Organise, Merge, Split, JPG->PDF, PDF->JPG) */}
        {showGridStudio && (
          <>
            {pages.length === 0 ? (
              <div className="mx-auto max-w-2xl pt-2">
                <div
                  data-testid="empty-dropzone"
                  className="rounded-2xl border border-dashed border-slate-200/90 bg-white/95 p-8 text-center shadow-xs sm:p-12 dark:border-slate-800 dark:bg-slate-900/85"
                >
                  <h1
                    data-testid="hero-tool-heading"
                    className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-white"
                  >
                    {activeToolMeta?.name ?? activeModeTab.fullLabel}
                  </h1>
                  <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                    {activeToolMeta?.description ?? 'Drop PDFs or images locally to begin.'}
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => openFilePicker()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 lg:min-h-10 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                    >
                      <Upload className="h-4 w-4" />
                      <span>Choose Files</span>
                    </button>
                    <button
                      type="button"
                      data-testid="load-sample-cta"
                      data-agent-action="load-sample"
                      onClick={handleLoadSampleFiles}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200/85 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 lg:min-h-10 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                      <span>Load Sample PDF</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <h1
                      data-testid="hero-tool-heading"
                      className="text-lg font-semibold tracking-tight text-slate-900 sm:text-xl dark:text-white"
                    >
                      {activeToolMeta?.name ?? activeModeTab.fullLabel}
                    </h1>
                    <nav
                      aria-label="Conversion workflow mode"
                      data-testid="mode-switcher"
                      className="hidden items-center gap-1 rounded-xl border border-slate-200/75 bg-slate-100/80 p-1 sm:inline-flex dark:border-slate-800 dark:bg-slate-900/80"
                    >
                      {MODE_TABS.map((tab) => (
                        <button
                          key={tab.mode}
                          type="button"
                          data-testid={`mode-tab-${tab.mode}`}
                          onClick={() => {
                            setMode(tab.mode);
                            navigateToTool(tab.slug);
                          }}
                          className={`inline-flex min-h-11 items-center rounded-lg px-2.5 py-1 text-xs font-medium transition lg:min-h-7 ${
                            mode === tab.mode
                              ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          {tab.shortLabel}
                        </button>
                      ))}
                    </nav>
                  </div>

                  {/* Mobile mode pills so mode-tab-* is reachable on < sm viewports too */}
                  <div className="grid w-full grid-cols-4 gap-1 rounded-xl border border-slate-200/75 bg-slate-100/80 p-1 sm:hidden dark:border-slate-800 dark:bg-slate-900/80">
                    {MODE_TABS.map((tab) => (
                      <button
                        key={tab.mode}
                        type="button"
                        data-testid={`mode-tab-${tab.mode}`}
                        onClick={() => {
                          setMode(tab.mode);
                          navigateToTool(tab.slug);
                        }}
                        className={`studio-mode-tab inline-flex min-h-11 items-center justify-center rounded-lg px-1 py-1.5 text-[11px] font-medium transition ${
                          mode === tab.mode
                            ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-800 dark:text-white'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {tab.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_370px]">
                  <div className="min-w-0 space-y-3.5">
                    <div
                      data-testid="workspace-toolbar"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 shadow-2xs dark:border-slate-800/85 dark:bg-slate-900/85"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          data-testid="workspace-page-count"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <FileStack className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {pages.length} {pages.length === 1 ? 'Page' : 'Pages'}
                          </span>
                        </span>

                        {selectedIds.size > 0 && (
                          <span
                            data-testid="selected-count-badge"
                            className="rounded-lg bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300"
                          >
                            {selectedIds.size} selected
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="header-add-files"
                          onClick={() => openFilePicker()}
                          className="hidden min-h-11 items-center gap-1 rounded-lg border border-slate-200/85 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 sm:inline-flex lg:min-h-8 lg:px-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </button>

                        <button
                          type="button"
                          data-testid="select-all-toggle"
                          onClick={() => {
                            if (selectedIds.size === pages.length) setSelectedIds(new Set());
                            else setSelectedIds(new Set(pages.map((p) => p.id)));
                          }}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200/85 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 lg:min-h-8 lg:px-2.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{selectedIds.size === pages.length ? 'Deselect' : 'Select All'}</span>
                        </button>

                        <button
                          type="button"
                          data-testid="batch-rotate-button"
                          onClick={handleRotateSelectedOrAll}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-200/85 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 lg:min-h-8 lg:px-2.5 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Rotate</span>
                        </button>

                        {selectedIds.size > 0 && (
                          <button
                            type="button"
                            data-testid="batch-delete-selected"
                            onClick={handleDeleteSelected}
                            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100 lg:min-h-8 lg:px-2.5 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Delete ({selectedIds.size})</span>
                          </button>
                        )}

                        <button
                          type="button"
                          data-testid="clear-workspace-button"
                          onClick={handleClearWorkspace}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 lg:min-h-8 lg:min-w-0 lg:px-2 dark:text-slate-400"
                        >
                          <span>Clear</span>
                        </button>
                      </div>
                    </div>

                    <PageGrid
                      pages={pages}
                      selectedIds={selectedIds}
                      splitChunkLabels={splitChunkLabels}
                      onToggleSelect={handleToggleSelect}
                      onReorder={handleReorder}
                      onRotatePage={handleRotatePage}
                      onDuplicatePage={handleDuplicatePage}
                      onInsertBlankAfter={(idx) => void handleInsertBlankAfter(idx)}
                      onDeletePage={handleDeletePage}
                      onOpenPreview={setPreviewPageId}
                      onAddMoreFiles={() => openFilePicker()}
                    />
                  </div>

                  <aside
                    aria-label="Export settings inspector"
                    data-testid="desktop-inspector"
                    className="hidden lg:block"
                  >
                    <div className="sticky top-18 rounded-2xl border border-slate-200/80 bg-white/95 p-5 shadow-xs dark:border-slate-800/85 dark:bg-slate-900/85">
                      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                          {activeModeTab.fullLabel}
                        </h2>
                        <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {mobilePresetBadge}
                        </span>
                      </div>

                      <InspectorControls
                        idPrefix="desktop"
                        mode={mode}
                        totalPages={pages.length}
                        selectedCount={selectedIds.size}
                        pdfOptions={pdfOptions}
                        imageOptions={imageOptions}
                        splitOptions={splitOptions}
                        onChangePdfOptions={(patch) => setPdfOptions((prev) => ({ ...prev, ...patch }))}
                        onChangeImageOptions={(patch) =>
                          setImageOptions((prev) => ({ ...prev, ...patch }))
                        }
                        onChangeSplitOptions={(patch) =>
                          setSplitOptions((prev) => ({ ...prev, ...patch }))
                        }
                      />

                      <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                        <button
                          type="button"
                          data-testid="desktop-export-button"
                          data-agent-action="export"
                          disabled={isExporting || pages.length === 0}
                          onClick={handleExport}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
                        >
                          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{isExporting ? 'Processing…' : fullExportLabel}</span>
                        </button>
                      </div>
                    </div>
                  </aside>
                </div>
              </div>
            )}
          </>
        )}
        </ErrorBoundary>
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="action-toast"
          className="safe-toast-offset pointer-events-none fixed right-0 left-0 z-35 flex justify-center"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-white shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-800">
            <span className="min-w-0 flex-1 truncate">{toast.message}</span>
            {toast.canUndo && canUndo && (
              <button
                type="button"
                data-testid="toast-undo-button"
                onClick={handleUndo}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-white px-3 py-1 text-xs font-semibold text-slate-950 transition hover:bg-slate-100 lg:min-h-8 lg:min-w-0 lg:px-2.5"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-slate-400 hover:text-white lg:h-7 lg:min-h-7 lg:w-7 lg:min-w-7"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showGridStudio && pages.length > 0 && (
        <div
          data-testid="mobile-action-dock"
          className="safe-dock fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/75 bg-white/90 backdrop-blur-xl lg:hidden dark:border-slate-800 dark:bg-[#0b0f19]/90"
        >
          <div className="mx-auto flex max-w-2xl items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              data-testid="mobile-add-button"
              onClick={() => openFilePicker()}
              aria-label="Add more files"
              className="studio-mobile-dock-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-200/85 bg-slate-50 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add</span>
            </button>

            <button
              type="button"
              data-testid="mobile-options-trigger"
              onClick={() => setMobileSheetOpen(true)}
              aria-label={`Configure export options (${mobilePresetBadge})`}
              className="studio-mobile-dock-btn inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/85 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="sm:hidden">{mobilePresetBadge}</span>
                <span className="hidden sm:inline">Options · {mobilePresetBadge}</span>
              </span>
            </button>

            <button
              type="button"
              data-testid="mobile-export-button"
              data-agent-action="export"
              disabled={isExporting || pages.length === 0}
              onClick={handleExport}
              className="studio-mobile-dock-btn inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50 sm:px-5 sm:text-sm dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{isExporting ? 'Working…' : shortExportLabel}</span>
              <span className="hidden sm:inline">{isExporting ? 'Processing…' : fullExportLabel}</span>
            </button>
          </div>
        </div>
      )}

      <MobileBottomSheet
        open={mobileSheetOpen}
        mode={mode}
        modeLabel={activeModeTab.fullLabel}
        exportLabel={fullExportLabel}
        isExporting={isExporting}
        totalPages={pages.length}
        selectedCount={selectedIds.size}
        pdfOptions={pdfOptions}
        imageOptions={imageOptions}
        splitOptions={splitOptions}
        onChangePdfOptions={(patch) => setPdfOptions((prev) => ({ ...prev, ...patch }))}
        onChangeImageOptions={(patch) => setImageOptions((prev) => ({ ...prev, ...patch }))}
        onChangeSplitOptions={(patch) => setSplitOptions((prev) => ({ ...prev, ...patch }))}
        onClose={() => setMobileSheetOpen(false)}
        onExportFromSheet={handleExport}
      />

      <LightboxModal
        pages={pages}
        documents={documents}
        activePageId={previewPageId}
        onSelectPageId={setPreviewPageId}
        onRotatePage={handleRotatePage}
        onDeletePage={handleDeletePage}
      />

      <InstallAppModal
        open={installModalOpen}
        platform={pwa.platform}
        isOnline={pwa.isOnline}
        offlineReady={pwa.offlineReady}
        canPromptInstall={pwa.canPromptInstall}
        onTriggerNativeInstall={pwa.triggerInstallPrompt}
        onClose={() => setInstallModalOpen(false)}
      />

      {isViewportDragOver && (
        <div
          data-testid="full-viewport-drop-overlay"
          className="pointer-events-none fixed inset-4 z-50 flex items-center justify-center rounded-3xl border-2 border-dashed border-indigo-500 bg-indigo-500/8 backdrop-blur-xs"
        >
          <div className="flex items-center gap-3 rounded-2xl bg-slate-900 px-6 py-3.5 text-sm font-semibold text-white shadow-2xl dark:bg-white dark:text-slate-950">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Drop files into OpenPDF</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
