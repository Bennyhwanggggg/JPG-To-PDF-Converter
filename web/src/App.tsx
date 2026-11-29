import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  CheckSquare,
  Download,
  FileStack,
  Layers,
  Lock,
  MonitorDown,
  Moon,
  Plus,
  Redo2,
  RefreshCw,
  RotateCw,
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
import { AgentGuideModal } from './components/AgentGuideModal';
import { InstallAppModal } from './components/InstallAppModal';
import { InspectorControls } from './components/InspectorControls';
import { LightboxModal } from './components/LightboxModal';
import { MobileBottomSheet } from './components/MobileBottomSheet';
import { PageGrid } from './components/PageGrid';
import { ToolHub } from './components/ToolHub';
import {
  VisualCanvasWorkspace,
  type CompletedExportFile,
  type SharedPdfHandoff,
  type VisualToolSlug,
} from './components/VisualCanvasWorkspace';
import {
  OPENPDF_HOME_SEO,
  OPENPDF_SITE_ORIGIN,
  buildToolPath,
  getToolMeta,
  resolveToolSlugFromUrl,
  type OpenPdfToolSlug,
} from './lib/openpdfCatalog';
import {
  registerOpenPdfOnWindowAndWebMcp,
  registerOpenPdfUiBridge,
} from './lib/agentApi';
import { registerLaunchQueueFileConsumer, usePwaStatus } from './lib/pwa';
import { parseUrlDeepLinkParams } from './lib/urlDeepLinks';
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
  exportSplitWorkspace,
  exportWorkspaceToImages,
  exportWorkspaceToPdf,
  importFilesIntoWorkspace,
  rotateAngle,
} from './lib/pdfEngine';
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

const MODE_TABS: readonly {
  mode: StudioMode;
  shortLabel: string;
  fullLabel: string;
}[] = [
  { mode: 'organize', shortLabel: 'Organize', fullLabel: 'Organize & Merge' },
  { mode: 'img2pdf', shortLabel: 'Img → PDF', fullLabel: 'Images to PDF' },
  { mode: 'pdf2img', shortLabel: 'PDF → Img', fullLabel: 'PDF to Images' },
  { mode: 'split', shortLabel: 'Split', fullLabel: 'Split & Extract' },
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
  format: 'png',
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

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem('pdf-studio-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors in private mode
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function detectInitialToolSlug(): OpenPdfToolSlug | null {
  if (typeof window === 'undefined') return null;
  const injected = (window as Window & { __OPENPDF_INITIAL_TOOL__?: string })
    .__OPENPDF_INITIAL_TOOL__;
  const resolvedFromUrl = resolveToolSlugFromUrl(
    window.location.pathname,
    window.location.search,
    import.meta.env.BASE_URL || '/',
  );
  if (resolvedFromUrl) return resolvedFromUrl;
  if (injected && getToolMeta(injected)) {
    return injected as OpenPdfToolSlug;
  }
  return null;
}

function mapToolSlugToStudioMode(slug: OpenPdfToolSlug | null): StudioMode {
  if (!slug) return 'organize';
  if (slug === 'split-pdf') return 'split';
  if (slug === 'pdf-to-jpg') return 'pdf2img';
  if (slug === 'jpg-to-pdf' || slug === 'pdf-scanner' || slug === 'html-to-pdf') {
    return 'img2pdf';
  }
  return 'organize';
}

export const App: React.FC = () => {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeToolSlug, setActiveToolSlug] = useState<OpenPdfToolSlug | null>(
    detectInitialToolSlug,
  );
  const [mode, setMode] = useState<StudioMode>(() =>
    mapToolSlugToStudioMode(detectInitialToolSlug()),
  );
  const [history, setHistory] = useState<HistoryState>(createInitialHistoryState);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [previewPageId, setPreviewPageId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [agentGuideOpen, setAgentGuideOpen] = useState(false);
  const [agentModeView, setAgentModeView] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? parseUrlDeepLinkParams(window.location.search).agentMode
      : false
  );

  const pwa = usePwaStatus();
  const activeToolMeta = useMemo(
    () => (activeToolSlug ? getToolMeta(activeToolSlug) ?? null : null),
    [activeToolSlug],
  );

  const isVisualCanvasTool =
    activeToolSlug === 'sign-pdf' ||
    activeToolSlug === 'edit-pdf' ||
    activeToolSlug === 'crop-pdf' ||
    activeToolSlug === 'redact-pdf';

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
  const historyRef = useRef(history);
  historyRef.current = history;

  const pages = history.present.pages;
  const documents = history.present.documents;
  const canUndo = history.past.length > 0;
  const canRedo = history.future.length > 0;

  const previewPage = useMemo(
    () => (previewPageId ? pages.find((p) => p.id === previewPageId) ?? null : null),
    [pages, previewPageId]
  );

  const sharedFirstPdf = useMemo<SharedPdfHandoff | null>(() => {
    const found = documents.find((d) => d.format === 'pdf');
    return found ? { id: found.id, name: found.name, bytes: found.bytes } : null;
  }, [documents]);

  const handleSelectVisualTool = useCallback((slug: VisualToolSlug) => {
    setActiveToolSlug(slug);
    setExportError(null);
    if (typeof window !== 'undefined') {
      const nextUrl = buildToolPath(slug, import.meta.env.BASE_URL || '/');
      window.history.pushState({}, '', nextUrl);
    }
  }, []);

  const handleVisualExportComplete = useCallback(
    (completed: CompletedExportFile) => {
      const copy = new Uint8Array(completed.bytes.byteLength);
      copy.set(completed.bytes);
      const blob = new Blob([copy], { type: completed.mimeType });
      triggerBrowserDownload(blob, completed.filename);
      setLastExport({
        blob,
        filename: completed.filename,
        mimeType: completed.mimeType,
        sizeBytes: completed.bytes.byteLength,
        itemCount: 1,
        createdAtMs: Date.now(),
        summary: completed.detail || 'Processed locally',
      });
    },
    []
  );

  // Sync `.dark` class and Mobile Safari `<meta name="theme-color">`
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('pdf-studio-theme', theme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0f172a' : '#4f46e5');
    }
  }, [theme]);

  // Revoke all remaining blob URLs on unmount
  useEffect(() => {
    return () => {
      revokeBlobUrls(collectAllHistoryBlobUrls(historyRef.current));
    };
  }, []);

  // iOS Safari Background Body Scroll Lock when Mobile Sheet, Install Modal, or Lightbox Modal is open
  useEffect(() => {
    if (!mobileSheetOpen && !installModalOpen && previewPage === null) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileSheetOpen, installModalOpen, previewPage]);

  // Auto-close mobile bottom sheet when resizing to desktop (`>= 1024px`)
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 5500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const commitWorkspaceChange = useCallback(
    (
      label: string,
      nextPages: WorkspacePage[],
      nextDocuments: SourceDocument[],
      toastSpec?: { message: string; canUndo?: boolean }
    ) => {
      setHistory((prev) => {
        const { nextState, evictedBlobUrls } = pushWorkspaceSnapshot(prev, {
          label,
          pages: nextPages,
          documents: nextDocuments,
        });
        if (evictedBlobUrls.length > 0) {
          revokeBlobUrls(evictedBlobUrls);
        }
        return nextState;
      });

      setSelectedIds((prevSelected) => {
        const reconciled = reconcileWorkspaceUiState(nextPages, prevSelected, previewPageId);
        return reconciled.selectedIds;
      });
      setPreviewPageId((prevPreviewId) => {
        const valid = prevPreviewId && nextPages.some((p) => p.id === prevPreviewId);
        return valid ? prevPreviewId : null;
      });

      if (toastSpec) {
        setToast({
          id: `toast-${Date.now()}`,
          message: toastSpec.message,
          kind: 'info',
          canUndo: toastSpec.canUndo,
        });
      }
    },
    [previewPageId]
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const undoneLabel = prev.present.label;
      const next = undoWorkspaceHistory(prev);
      setSelectedIds((currSel) => {
        const reconciled = reconcileWorkspaceUiState(next.present.pages, currSel, previewPageId);
        return reconciled.selectedIds;
      });
      setPreviewPageId((currPreview) =>
        currPreview && next.present.pages.some((p) => p.id === currPreview)
          ? currPreview
          : null
      );
      setToast({
        id: `undo-${Date.now()}`,
        message: `Undid: ${undoneLabel}`,
        kind: 'info',
        canUndo: false,
      });
      return next;
    });
  }, [previewPageId]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const next = redoWorkspaceHistory(prev);
      setSelectedIds((currSel) => {
        const reconciled = reconcileWorkspaceUiState(next.present.pages, currSel, previewPageId);
        return reconciled.selectedIds;
      });
      setPreviewPageId((currPreview) =>
        currPreview && next.present.pages.some((p) => p.id === currPreview)
          ? currPreview
          : null
      );
      setToast({
        id: `redo-${Date.now()}`,
        message: `Redid: ${next.present.label}`,
        kind: 'info',
        canUndo: false,
      });
      return next;
    });
  }, [previewPageId]);

  // Global Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z / Ctrl+Y keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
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

      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (canUndo) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        (e.key.toLowerCase() === 'z' && e.shiftKey) ||
        (e.key.toLowerCase() === 'y' && !e.metaKey)
      ) {
        if (canRedo) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canUndo, canRedo, handleUndo, handleRedo]);

  const handleFilesSelected = useCallback(
    async (incomingFiles: FileList | File[]) => {
      const fileArray = Array.from(incomingFiles);
      if (fileArray.length === 0) return;

      setIsImporting(true);
      setExportError(null);
      setProgressText(`Reading ${fileArray.length} ${fileArray.length === 1 ? 'file' : 'files'}…`);

      try {
        const result = await importFilesIntoWorkspace(fileArray, {
          onProgress: (done, total) => {
            setProgressText(`Decoded ${done} of ${total} files…`);
          },
        });

        if (result.issues.length > 0) {
          setIssues((prev) => [...result.issues, ...prev].slice(0, 8));
        }

        if (result.pages.length > 0) {
          const nextPages = [...historyRef.current.present.pages, ...result.pages];
          const nextDocs = [...historyRef.current.present.documents, ...result.documents];

          // Update default split range nicely when first multi-page doc arrives
          if (historyRef.current.present.pages.length === 0 && result.pages.length > 1) {
            setSplitOptions((prev) => ({
              ...prev,
              rangeExpression: `1-${Math.min(2, result.pages.length)}`,
            }));
          }

          // Smart default output stem from first uploaded file if untouched
          const firstStem = result.documents[0]?.name.replace(/\.[^.]+$/, '');
          if (firstStem && historyRef.current.present.pages.length === 0) {
            setPdfOptions((prev) =>
              prev.outputName === 'studio-document' ? { ...prev, outputName: firstStem } : prev
            );
            setImageOptions((prev) =>
              prev.outputName === 'exported-pages'
                ? { ...prev, outputName: firstStem }
                : prev
            );
            setSplitOptions((prev) =>
              prev.outputName === 'split-document'
                ? { ...prev, outputName: `${firstStem}-split` }
                : prev
            );
          }

          commitWorkspaceChange(
            `Added ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}`,
            nextPages,
            nextDocs
          );
        }
      } finally {
        setIsImporting(false);
        setProgressText(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [commitWorkspaceChange]
  );

  const handleLoadSampleFiles = useCallback(async () => {
    setIsImporting(true);
    setProgressText('Generating sample PDF, SVG & PNG files…');
    try {
      const sampleFiles = await generateSampleFiles();
      await handleFilesSelected(sampleFiles);
    } finally {
      setIsImporting(false);
      setProgressText(null);
    }
  }, [handleFilesSelected]);

  useEffect(() => {
    registerLaunchQueueFileConsumer((launchedFiles) => {
      void handleFilesSelected(launchedFiles);
    });
  }, [handleFilesSelected]);

  const didInitRouteRef = useRef(false);
  useEffect(() => {
    if (!didInitRouteRef.current) {
      didInitRouteRef.current = true;
      if (activeToolSlug === 'compress-pdf') {
        setPdfOptions((prev) => ({ ...prev, compression: 'compact', outputName: 'compressed-document' }));
      } else if (activeToolSlug === 'edit-pdf') {
        setPdfOptions((prev) => ({ ...prev, outputName: 'edited-document', pageNumbersEnabled: true }));
      } else if (activeToolSlug === 'sign-pdf') {
        setPdfOptions((prev) => ({ ...prev, outputName: 'signed-document', watermarkText: 'SIGNED & VERIFIED' }));
      } else if (activeToolSlug === 'merge-pdf') {
        setPdfOptions((prev) => ({ ...prev, outputName: 'merged-document' }));
      } else if (activeToolSlug === 'page-numbers') {
        setPdfOptions((prev) => ({ ...prev, pageNumbersEnabled: true }));
      } else if (activeToolSlug === 'watermark-pdf') {
        setPdfOptions((prev) => ({ ...prev, watermarkText: 'CONFIDENTIAL' }));
      }

      if (typeof window !== 'undefined') {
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
          setImageOptions((prev) => ({ ...prev, pageRangeFilter: deep.ranges! }));
        }
        if (deep.outputName) {
          setPdfOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
          setImageOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
          setSplitOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
        }
        if (deep.sample) {
          void handleLoadSampleFiles();
        }
      }
    }

    const onPopState = () => {
      const nextSlug = detectInitialToolSlug();
      setActiveToolSlug(nextSlug);
      setMode(mapToolSlugToStudioMode(nextSlug));
      setAgentModeView(parseUrlDeepLinkParams(window.location.search).agentMode);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeToolSlug, handleLoadSampleFiles]);

  const handleInstallAppClick = useCallback(async () => {
    if (pwa.canPromptInstall) {
      const outcome = await pwa.triggerInstallPrompt();
      if (outcome !== 'unavailable') {
        return;
      }
    }
    setInstallModalOpen(true);
  }, [pwa]);

  const navigateToToolSlug = useCallback((slug: OpenPdfToolSlug | null) => {
    setActiveToolSlug(slug);
    setMode(mapToolSlugToStudioMode(slug));
    setExportError(null);
    if (typeof window !== 'undefined') {
      const base = import.meta.env.BASE_URL || '/';
      const nextUrl = buildToolPath(slug, base);
      if (window.location.pathname !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
      const meta = slug ? getToolMeta(slug) : null;
      document.title = meta ? meta.seoTitle : OPENPDF_HOME_SEO.title;
      const canon = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (canon) {
        canon.href = `${OPENPDF_SITE_ORIGIN}${nextUrl}`;
      }
    }
  }, []);

  const agentStatus: 'idle' | 'busy' | 'ready' | 'error' =
    isImporting || isExporting
      ? 'busy'
      : exportError
        ? 'error'
        : lastExport || pages.length > 0
          ? 'ready'
          : 'idle';

  useEffect(() => {
    registerOpenPdfOnWindowAndWebMcp();
    registerOpenPdfUiBridge({
      openTool: (slug) => {
        navigateToToolSlug(slug);
      },
      loadSample: async (slug) => {
        if (slug !== undefined && slug !== activeToolSlug) {
          navigateToToolSlug(slug);
        }
        await handleLoadSampleFiles();
        return {
          ok: true,
          tool: slug ?? activeToolSlug ?? 'merge-pdf',
          pageCount: historyRef.current.present.pages.length,
        };
      },
      getState: () => ({
        activeTool: activeToolSlug,
        status: agentStatus,
        pageCount: pages.length,
        lastExportFilename: lastExport?.filename ?? null,
      }),
    });
    return () => {
      registerOpenPdfUiBridge(null);
    };
  }, [activeToolSlug, agentStatus, handleLoadSampleFiles, lastExport, navigateToToolSlug, pages.length]);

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
        documents
      );
    },
    [pages, documents, commitWorkspaceChange]
  );

  const handleRotatePage = useCallback(
    (id: string, delta: 90 | -90) => {
      const idx = pages.findIndex((p) => p.id === id);
      if (idx < 0) return;
      const nextPages = pages.map((p) =>
        p.id === id ? { ...p, rotation: rotateAngle(p.rotation, delta) } : p
      );
      commitWorkspaceChange(`Rotated page ${idx + 1}`, nextPages, documents);
    },
    [pages, documents, commitWorkspaceChange]
  );

  const handleRotateSelectedOrAll = useCallback(() => {
    if (pages.length === 0) return;
    const hasSelection = selectedIds.size > 0;
    const nextPages = pages.map((p) =>
      !hasSelection || selectedIds.has(p.id)
        ? { ...p, rotation: rotateAngle(p.rotation, 90) }
        : p
    );
    commitWorkspaceChange(
      hasSelection ? `Rotated ${selectedIds.size} selected pages` : 'Rotated all pages',
      nextPages,
      documents
    );
  }, [pages, documents, selectedIds, commitWorkspaceChange]);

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
    [pages, documents, commitWorkspaceChange]
  );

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
    [pages, documents, commitWorkspaceChange]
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
      }
    );
  }, [pages, documents, selectedIds, commitWorkspaceChange]);

  const handleClearWorkspace = useCallback(() => {
    if (pages.length === 0) return;
    const count = pages.length;
    setLastExport(null);
    setMobileSheetOpen(false);
    commitWorkspaceChange('Cleared workspace', [], [], {
      message: `Cleared ${count} ${count === 1 ? 'page' : 'pages'} from workspace`,
      canUndo: true,
    });
  }, [pages.length, commitWorkspaceChange]);

  const handleToggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleExport = useCallback(async () => {
    if (pages.length === 0 || isExporting) return;

    setIsExporting(true);
    setExportError(null);
    setProgressText('Synthesizing output locally…');

    try {
      let artifact: ExportArtifact;
      if (mode === 'pdf2img') {
        artifact = await exportWorkspaceToImages(
          pages,
          documents,
          imageOptions,
          (done, total) => setProgressText(`Rendered ${done} of ${total} images…`)
        );
      } else if (mode === 'split') {
        artifact = await exportSplitWorkspace(
          pages,
          documents,
          selectedIds,
          splitOptions,
          pdfOptions,
          (done, total) => setProgressText(`Built ${done} of ${total} PDF parts…`)
        );
      } else {
        artifact = await exportWorkspaceToPdf(pages, documents, pdfOptions, (done, total) =>
          setProgressText(`Embedded ${done} of ${total} pages…`)
        );
      }

      setLastExport(artifact);
      setMobileSheetOpen(false);
      triggerBrowserDownload(artifact.blob, artifact.filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Export failed. Check your settings and try again.'
      );
    } finally {
      setIsExporting(false);
      setProgressText(null);
    }
  }, [
    pages,
    documents,
    mode,
    imageOptions,
    splitOptions,
    pdfOptions,
    selectedIds,
    isExporting,
  ]);

  const handleShareLastExport = useCallback(async () => {
    if (!lastExport) return;
    const outcome = await shareExportedFile(
      lastExport.blob,
      lastExport.filename,
      lastExport.mimeType
    );
    if (outcome === 'unsupported') {
      triggerBrowserDownload(lastExport.blob, lastExport.filename);
    }
  }, [lastExport]);

  // Derived UI labels & badges
  const activeModeTab = MODE_TABS.find((t) => t.mode === mode) ?? MODE_TABS[0];

  const mobilePresetBadge = useMemo(() => {
    if (mode === 'pdf2img') {
      const fmt = imageOptions.format === 'jpeg' ? 'JPG' : imageOptions.format.toUpperCase();
      return `${fmt} · ${imageOptions.dpi} DPI`;
    }
    if (mode === 'split') {
      if (splitOptions.strategy === 'burst') return 'Burst All';
      if (splitOptions.strategy === 'every-n') return `Every ${splitOptions.everyNPages}p`;
      if (splitOptions.strategy === 'extract-selected') return `${selectedIds.size} Selected`;
      return splitOptions.rangeExpression.trim() || 'Ranges';
    }
    const size = pdfOptions.pageSize === 'fit' ? 'Fit' : pdfOptions.pageSize.toUpperCase();
    const orient =
      pdfOptions.pageSize === 'fit'
        ? 'Orig'
        : pdfOptions.orientation === 'auto'
          ? 'Auto'
          : pdfOptions.orientation === 'portrait'
            ? 'Port'
            : 'Land';
    return `${size} · ${orient}`;
  }, [mode, imageOptions, splitOptions, pdfOptions, selectedIds.size]);

  const shortExportLabel =
    mode === 'pdf2img' ? 'Export Images' : mode === 'split' ? 'Split PDF' : 'Export PDF';

  const fullExportLabel =
    mode === 'pdf2img'
      ? `Export Images (${pages.length})`
      : mode === 'split'
        ? 'Split & Download'
        : `Export PDF (${pages.length})`;

  const uniqueFormats = useMemo(() => {
    const set = new Set(pages.map((p) => p.sourceFormat.toUpperCase()));
    return [...set];
  }, [pages]);

  const canNativeShareLastExport = useMemo(() => {
    if (!lastExport) return false;
    return canShareExportedFile(lastExport.blob, lastExport.filename, lastExport.mimeType);
  }, [lastExport]);

  // Window-level drag-and-drop file ingestion
  const handleShellDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsViewportDragOver(true);
  };

  const handleShellDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleShellDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsViewportDragOver(false);
    }
  };

  const handleShellDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsViewportDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div
      onDragEnter={handleShellDragEnter}
      onDragOver={handleShellDragOver}
      onDragLeave={handleShellDragLeave}
      onDrop={handleShellDrop}
      className="app-shell flex flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Hidden Universal File / Photo Input */}
      <input
        ref={fileInputRef}
        data-testid="studio-file-input"
        data-agent-input={isVisualCanvasTool ? undefined : 'file'}
        data-agent-file-input={isVisualCanvasTool ? undefined : 'primary'}
        type="file"
        multiple
        accept={ACCEPT_FILE_TYPES}
        onChange={(e) => {
          if (e.target.files) {
            void handleFilesSelected(e.target.files);
          }
        }}
        className="sr-only"
      />

      {/* Sticky Single-Line Top Header (Strictly <= 56px & 320px Ultra-Narrow Safe!) */}
      <header
        data-testid="studio-header"
        className="safe-header app-chrome-noselect sticky top-0 z-30 border-b border-slate-200/80 bg-white/92 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/92"
      >
        <div className="studio-header-inner mx-auto flex max-w-7xl items-center justify-between gap-1 py-1.5 sm:gap-3 sm:py-2">
          {/* Brand Logo + Privacy / Offline Status Pill */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs sm:h-9 sm:w-9">
              <Layers className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span
                  data-testid="brand-title"
                  className="text-sm font-bold tracking-tight whitespace-nowrap text-slate-900 dark:text-white sm:text-base"
                >
                  OpenPDF
                </span>
                {pwa.isOnline ? (
                  <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 md:inline-flex dark:bg-emerald-400/15 dark:text-emerald-300">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    <span>{pwa.offlineReady ? 'Offline Ready' : 'Local Only'}</span>
                  </span>
                ) : (
                  <span className="hidden items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800 md:inline-flex dark:text-amber-300">
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    <span>Offline</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right Header Controls: For Agents / Install App / Undo / Redo / Add / Theme */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              data-testid="open-agent-guide"
              data-agent-action="open-agent-guide"
              onClick={() => setAgentGuideOpen(true)}
              aria-label="For AI Agents — Open window.openpdf SDK & WebMCP Guide"
              title="For AI Agents — window.openpdf SDK & WebMCP"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-200 bg-rose-50/90 text-rose-700 transition hover:bg-rose-100 sm:h-10 sm:w-auto sm:gap-1.5 sm:px-2.5 dark:border-rose-800/80 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
            >
              <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden text-xs font-semibold sm:inline">For Agents</span>
            </button>

            {!pwa.isStandalone && (
              <button
                type="button"
                data-testid="install-app-button"
                onClick={() => {
                  void handleInstallAppClick();
                }}
                aria-label="Install OpenPDF App"
                title="Install OpenPDF App for 100% offline use"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50/90 text-indigo-700 transition hover:bg-indigo-100 sm:h-10 sm:w-auto sm:gap-1.5 sm:px-3 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-200 dark:hover:bg-indigo-900/60"
              >
                <MonitorDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden text-xs font-semibold sm:inline">Install App</span>
              </button>
            )}

            <button
              type="button"
              data-testid="undo-button"
              disabled={!canUndo}
              onClick={handleUndo}
              aria-label={
                canUndo
                  ? `Undo (${history.present.label})`
                  : 'Undo (nothing to undo)'
              }
              title={canUndo ? `Undo: ${history.present.label} (Cmd/Ctrl+Z)` : 'Undo'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:h-10 sm:w-auto sm:px-2.5"
            >
              <Undo2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden text-xs font-semibold lg:ml-1.5 lg:inline">Undo</span>
            </button>

            <button
              type="button"
              data-testid="redo-button"
              disabled={!canRedo}
              onClick={handleRedo}
              aria-label={
                canRedo
                  ? `Redo (${history.future[0]?.label})`
                  : 'Redo (nothing to redo)'
              }
              title={canRedo ? `Redo: ${history.future[0]?.label} (Cmd/Ctrl+Shift+Z)` : 'Redo'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:h-10 sm:w-auto sm:px-2.5"
            >
              <Redo2 className="h-4 w-4" aria-hidden="true" />
              <span className="hidden text-xs font-semibold lg:ml-1.5 lg:inline">Redo</span>
            </button>

            {pages.length > 0 && (
              <button
                type="button"
                data-testid="header-add-files"
                onClick={() => openFilePicker()}
                className="hidden h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 sm:inline-flex"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Files</span>
              </button>
            )}

            <button
              type="button"
              data-testid="theme-toggle"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 sm:h-10 sm:w-10 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-600" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* All-4-Modes-Visible Responsive Tab Bar (`grid-cols-4` — zero horizontal tab overflow even at 320px!) */}
      <div className="safe-main-x app-chrome-noselect border-b border-slate-200/80 bg-white/85 py-1.5 backdrop-blur-xs dark:border-slate-800/80 dark:bg-slate-900/85">
        <div className="studio-header-modes mx-auto max-w-7xl space-y-1.5">
          <nav
            aria-label="Conversion workflow mode"
            data-testid="mode-switcher"
            className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100/95 p-1 dark:bg-slate-800/90"
          >
            {MODE_TABS.map((tab) => {
              const active = !isVisualCanvasTool && mode === tab.mode;
              return (
                <button
                  key={tab.mode}
                  type="button"
                  data-testid={`mode-tab-${tab.mode}`}
                  aria-pressed={active}
                  onClick={() => {
                    setActiveToolSlug(null);
                    setMode(tab.mode);
                    setExportError(null);
                    if (typeof window !== 'undefined' && isVisualCanvasTool) {
                      window.history.pushState(
                        {},
                        '',
                        buildToolPath(null, import.meta.env.BASE_URL || '/')
                      );
                    }
                  }}
                  className={`studio-mode-tab flex min-h-[38px] min-w-0 items-center justify-center rounded-xl px-1 py-1.5 text-center text-[11px] font-semibold whitespace-nowrap transition sm:min-h-[40px] sm:px-3 sm:text-xs ${
                    active
                      ? 'bg-white text-indigo-600 shadow-xs dark:bg-indigo-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <span className="truncate sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden truncate sm:inline">{tab.fullLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Direct Canvas Studios Row: Edit PDF · Sign PDF · Crop PDF · Redact PDF */}
          <nav
            aria-label="Interactive PDF canvas tools"
            data-testid="canvas-tool-switcher"
            className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100/80 p-1 dark:bg-slate-800/75"
          >
            {(
              [
                { slug: 'edit-pdf', short: 'Edit PDF', full: 'Edit PDF' },
                { slug: 'sign-pdf', short: 'Sign PDF', full: 'Sign PDF' },
                { slug: 'crop-pdf', short: 'Crop PDF', full: 'Crop PDF' },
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
                  onClick={() => handleSelectVisualTool(item.slug)}
                  className={`studio-mode-tab flex min-h-[36px] min-w-0 items-center justify-center rounded-xl px-1 py-1 text-center text-[11px] font-semibold whitespace-nowrap transition sm:min-h-[38px] sm:px-3 sm:text-xs ${
                    active
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  <span className="truncate sm:hidden">{item.short}</span>
                  <span className="hidden truncate sm:inline">{item.full}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Main Content Container */}
      <main
        id="main-content"
        data-agent-workspace="openpdf"
        data-agent-ready="true"
        data-agent-tool={activeToolSlug ?? 'hub'}
        data-agent-status={agentStatus}
        className="safe-main-x workspace-scroll-clearance mx-auto w-full max-w-7xl flex-1 pt-4 sm:pt-6"
      >
        {agentModeView && (
          <section
            data-testid="agent-mode-view"
            aria-label="OpenPDF Agent Mode Reference"
            className="mb-4 rounded-2xl border border-rose-200 bg-white p-4 shadow-2xs dark:border-rose-800/70 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <h2 className="text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                  OpenPDF Agent Mode (`?mode=agent`) — 17 Client-Side Tools Ready
                </h2>
              </div>
              <div className="flex flex-wrap gap-2.5 text-xs font-mono">
                <a href="/llms.txt" className="underline">
                  /llms.txt
                </a>
                <a href="/agent-tools.json" className="underline">
                  /agent-tools.json
                </a>
                <a href="/openapi.json" className="underline">
                  /openapi.json
                </a>
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              SDK: <code className="font-mono">window.openpdf.listTools()</code> ·{' '}
              <code className="font-mono">await window.openpdf.inspectPdf(bytes)</code> ·{' '}
              <code className="font-mono">await window.openpdf.run(slug, params)</code> · WebMCP:{' '}
              <code className="font-mono">document.modelContext</code> /{' '}
              <code className="font-mono">navigator.modelContext</code>
            </p>
          </section>
        )}
        {/* Reassuring Non-Blocking Offline Mode Pill */}
        {!pwa.isOnline && (
          <div
            role="status"
            aria-live="polite"
            data-testid="offline-mode-pill"
            className="mb-4 flex items-center justify-center gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/95 px-4 py-2 text-xs font-semibold text-amber-950 shadow-2xs sm:text-sm dark:border-amber-800/70 dark:bg-amber-950/55 dark:text-amber-100"
          >
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Offline Mode • All 17 tools work without internet</span>
          </div>
        )}
        {/* Progress Pill */}
        {progressText && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center gap-2.5 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm font-medium text-blue-800 dark:border-blue-900/70 dark:bg-blue-950/50 dark:text-blue-200"
          >
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-blue-600 dark:bg-blue-400" />
            <span>{progressText}</span>
          </div>
        )}

        {/* Import / Validation Error Banner List (`role="alert"`) */}
        {(issues.length > 0 || exportError) && (
          <div className="mb-4 space-y-2.5" role="alert" data-testid="error-banner-region">
            {exportError && (
              <div
                data-testid="export-error-alert"
                className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-100"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">Export Check</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
                      {exportError}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setExportError(null)}
                  aria-label="Dismiss export error"
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/40"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {issues.map((issue) => (
              <div
                key={issue.id}
                data-testid="import-error-alert"
                data-error-code={issue.code}
                className="flex items-start justify-between gap-3 rounded-2xl border border-amber-300/80 bg-amber-50 p-3.5 text-sm text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/45 dark:text-amber-100"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold">{issue.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
                      {issue.message}
                    </p>
                    {issue.cliHint && (
                      <code className="mt-2 block overflow-x-auto rounded-lg bg-amber-900/10 px-2.5 py-1.5 font-mono text-[11px] text-amber-950 dark:bg-black/35 dark:text-amber-200">
                        {issue.cliHint}
                      </code>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setIssues((prev) => prev.filter((item) => item.id !== issue.id))
                  }
                  aria-label={`Dismiss notice for ${issue.filename}`}
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-amber-800 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/40"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Export Ready Banner (with Native iOS Mobile Safari Share Sheet + Download Again!) */}
        {lastExport && (
          <div
            data-testid="export-ready-banner"
            data-agent-result="export-ready"
            data-agent-filename={lastExport.filename}
            data-agent-result-bytes={lastExport.sizeBytes}
            className="mb-4 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-3.5 dark:border-emerald-900/70 dark:bg-emerald-950/45 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-emerald-950 dark:text-emerald-100">
                  Ready: {lastExport.filename}
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-300">
                  {lastExport.summary} · {formatBytes(lastExport.sizeBytes)} · Processed 100% on-device
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canNativeShareLastExport && (
                <button
                  type="button"
                  data-testid="export-share-button"
                  onClick={handleShareLastExport}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                  <span>Share / Save to Files</span>
                </button>
              )}

              <button
                type="button"
                data-testid="export-download-again"
                onClick={() => triggerBrowserDownload(lastExport.blob, lastExport.filename)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-200"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download Again</span>
              </button>

              <button
                type="button"
                onClick={() => setLastExport(null)}
                aria-label="Dismiss export banner"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-emerald-700 hover:bg-emerald-200/50 dark:text-emerald-300"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Empty Workspace -> Smallpdf-Style Tool Hub | Visual Canvas Studio | Loaded Workspace -> Grid + Desktop Inspector */}
        {isVisualCanvasTool && activeToolSlug ? (
          <VisualCanvasWorkspace
            toolSlug={activeToolSlug as VisualToolSlug}
            initialPdf={sharedFirstPdf}
            onSyncSharedPdf={async (file) => {
              if (!documents.some((d) => d.format === 'pdf' && d.name === file.name)) {
                await handleFilesSelected([file]);
              }
            }}
            onExportComplete={handleVisualExportComplete}
            onToast={(type, title) => {
              if (type === 'error') {
                setExportError(title);
              }
            }}
          />
        ) : pages.length === 0 ? (
          <ToolHub
            activeMode={mode}
            activeToolMeta={activeToolMeta}
            basePath={import.meta.env.BASE_URL || '/'}
            isImporting={isImporting}
            isStandalone={pwa.isStandalone}
            isOnline={pwa.isOnline}
            offlineReady={pwa.offlineReady}
            onSelectMode={setMode}
            onSelectToolSlug={(slug) => navigateToToolSlug(slug)}
            onOpenFilePicker={openFilePicker}
            onLoadSampleFiles={handleLoadSampleFiles}
            onInstallApp={() => {
              void handleInstallAppClick();
            }}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
            {/* Left / Main Column: Summary & Batch Bar + Thumbnail Grid */}
            <div className="min-w-0 space-y-3.5">
              {/* Live Summary & Batch Action Toolbar */}
              <div
                data-testid="workspace-toolbar"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    data-testid="workspace-page-count"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  >
                    <FileStack className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {pages.length} {pages.length === 1 ? 'Page' : 'Pages'}
                    </span>
                  </span>

                  <span className="rounded-xl bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {uniqueFormats.join(' + ')}
                  </span>

                  {selectedIds.size > 0 && (
                    <span
                      data-testid="selected-count-badge"
                      className="rounded-xl bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                    >
                      {selectedIds.size} selected
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    data-testid="select-all-toggle"
                    onClick={() => {
                      if (selectedIds.size === pages.length) {
                        setSelectedIds(new Set());
                      } else {
                        setSelectedIds(new Set(pages.map((p) => p.id)));
                      }
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 sm:min-h-[38px] sm:px-2.5 sm:py-1.5 sm:text-xs"
                  >
                    <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">
                      {selectedIds.size === pages.length ? 'None' : 'Select All'}
                    </span>
                    <span className="hidden sm:inline">
                      {selectedIds.size === pages.length ? 'Deselect' : 'Select All'}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="batch-rotate-button"
                    onClick={handleRotateSelectedOrAll}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 sm:min-h-[38px] sm:px-2.5 sm:py-1.5 sm:text-xs"
                  >
                    <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">
                      {selectedIds.size > 0 ? 'Rotate' : 'Rotate All'}
                    </span>
                    <span className="hidden sm:inline">
                      {selectedIds.size > 0 ? 'Rotate Selected' : 'Rotate All'}
                    </span>
                  </button>

                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      data-testid="batch-delete-selected"
                      onClick={handleDeleteSelected}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 sm:min-h-[38px] sm:px-2.5 sm:py-1.5 sm:text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Delete ({selectedIds.size})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="clear-workspace-button"
                    onClick={handleClearWorkspace}
                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 sm:min-h-[38px] sm:px-2.5 sm:py-1.5 sm:text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              {/* Mobile Drag Hint Strip */}
              <p className="flex items-center justify-between px-1 text-xs text-slate-500 dark:text-slate-400 lg:hidden">
                <span>Drag any # badge to reorder · Tap card to preview</span>
                <button
                  type="button"
                  onClick={handleLoadSampleFiles}
                  className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>+ Sample</span>
                </button>
              </p>

              {/* Responsive Page Grid */}
              <PageGrid
                pages={pages}
                selectedIds={selectedIds}
                onToggleSelect={handleToggleSelect}
                onReorder={handleReorder}
                onRotatePage={handleRotatePage}
                onDuplicatePage={handleDuplicatePage}
                onDeletePage={handleDeletePage}
                onOpenPreview={setPreviewPageId}
                onAddMoreFiles={() => openFilePicker()}
              />
            </div>

            {/* Desktop Persistent Side-by-Side Inspector (`>= lg`) */}
            <aside
              aria-label="Export settings inspector"
              data-testid="desktop-inspector"
              className="hidden lg:block"
            >
              <div className="sticky top-28 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {activeModeTab.fullLabel}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Configure layout &amp; output format
                    </p>
                  </div>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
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
                  onChangePdfOptions={(patch) =>
                    setPdfOptions((prev) => ({ ...prev, ...patch }))
                  }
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
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-50"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{isExporting ? 'Processing Locally…' : fullExportLabel}</span>
                  </button>
                  <p className="mt-2 text-center text-[11px] text-slate-500 dark:text-slate-400">
                    100% browser execution · Zero files uploaded
                  </p>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>

      <footer className="safe-main-x mt-8 border-t border-slate-200/80 bg-white/80 py-5 text-xs text-slate-500 dark:border-slate-800/80 dark:bg-slate-900/70 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center">
          <p>
            <strong className="text-slate-700 dark:text-slate-200">OpenPDF</strong> — 100% Free
            Forever · Offline Ready · Zero Server Uploads
          </p>
          <nav aria-label="Footer Trust and Agent Discovery" className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-testid="footer-open-agent-guide"
              onClick={() => setAgentGuideOpen(true)}
              className="font-semibold text-rose-600 hover:underline dark:text-rose-400"
            >
              For AI Agents
            </button>
            <a href="/llms.txt" className="hover:underline">
              llms.txt
            </a>
            <a href="/agent-tools.json" className="hover:underline">
              agent-tools.json
            </a>
            <a href="/openapi.json" className="hover:underline">
              openapi.json
            </a>
            <a href="/docs/" className="hover:underline">
              Docs
            </a>
            <a href="/about/" className="hover:underline">
              About
            </a>
            <a href="/privacy/" className="hover:underline">
              Privacy
            </a>
            <a href="/contact/" className="hover:underline">
              Contact
            </a>
          </nav>
        </div>
      </footer>

      {/* Actionable Undo Toast (Positioned Safely Above Mobile Sticky Dock) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="action-toast"
          className="safe-toast-offset pointer-events-none fixed right-0 left-0 z-35 flex justify-center"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-800">
            <span className="truncate">{toast.message}</span>
            {toast.canUndo && canUndo && (
              <button
                type="button"
                data-testid="toast-undo-button"
                onClick={handleUndo}
                className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg bg-blue-500 px-2.5 py-1 text-xs font-bold text-white transition hover:bg-blue-400"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="inline-flex min-h-[34px] min-w-[30px] shrink-0 items-center justify-center text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Action Dock (`< lg` when pages are present in grid mode) */}
      {pages.length > 0 && !isVisualCanvasTool && (
        <div
          data-testid="mobile-action-dock"
          className="safe-dock fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/90 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex max-w-2xl items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              data-testid="mobile-add-button"
              onClick={() => openFilePicker()}
              aria-label="Add more files or photos"
              className="studio-mobile-dock-btn inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:px-3.5"
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Add</span>
            </button>

            <button
              type="button"
              data-testid="mobile-options-trigger"
              onClick={() => setMobileSheetOpen(true)}
              aria-label={`Configure export options (${mobilePresetBadge})`}
              className="studio-mobile-dock-btn inline-flex min-h-[46px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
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
              className="studio-mobile-dock-btn inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-blue-600 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white shadow-sm shadow-blue-600/25 transition hover:bg-blue-700 disabled:opacity-50 sm:px-5 sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">{isExporting ? 'Working…' : shortExportLabel}</span>
              <span className="hidden sm:inline">{isExporting ? 'Processing…' : fullExportLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Bottom-Sheet Settings Drawer */}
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

      {/* Full-Screen Touch-Swipe & Landscape-Safe Lightbox Modal */}
      <LightboxModal
        pages={pages}
        documents={documents}
        activePageId={previewPageId}
        onSelectPageId={setPreviewPageId}
        onRotatePage={handleRotatePage}
        onDeletePage={handleDeletePage}
      />

      {/* Subtle Non-Blocking Service Worker Update Toast */}
      {pwa.updateAvailable && !toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="sw-update-toast"
          className="safe-toast-offset pointer-events-none fixed right-0 left-0 z-35 flex justify-center"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-indigo-500/50 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md">
            <RefreshCw className="h-4 w-4 shrink-0 text-indigo-400" aria-hidden="true" />
            <span className="truncate">New version of OpenPDF ready</span>
            <button
              type="button"
              data-testid="sw-update-button"
              onClick={pwa.applySwUpdate}
              className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white transition hover:bg-indigo-500"
            >
              Update
            </button>
          </div>
        </div>
      )}

      {/* For AI Agents Reference Modal */}
      <AgentGuideModal
        open={agentGuideOpen}
        activeToolSlug={activeToolSlug}
        onClose={() => setAgentGuideOpen(false)}
      />

      {/* Cross-Platform Install App Modal (iOS Safari / macOS Safari / Desktop) */}
      <InstallAppModal
        open={installModalOpen}
        platform={pwa.platform}
        isOnline={pwa.isOnline}
        offlineReady={pwa.offlineReady}
        canPromptInstall={pwa.canPromptInstall}
        onTriggerNativeInstall={pwa.triggerInstallPrompt}
        onClose={() => setInstallModalOpen(false)}
      />

      {/* Full-Viewport Drag-Over Overlay */}
      {isViewportDragOver && (
        <div
          data-testid="full-viewport-drop-overlay"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-950/60 p-6 backdrop-blur-xs"
        >
          <div className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-blue-300 bg-slate-900/95 px-8 py-10 text-center text-white shadow-2xl">
            <Upload className="mb-3 h-12 w-12 text-blue-400" aria-hidden="true" />
            <p className="text-lg font-bold">Drop Files Anywhere to Import</p>
            <p className="mt-1 text-xs text-slate-300">
              PDF, JPG, PNG, WebP, TIFF, SVG, AVIF, GIF, BMP &amp; ICO · 100% Local
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
