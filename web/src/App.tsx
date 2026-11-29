import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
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
import { PDFDocument } from 'pdf-lib';
import { InstallAppModal } from './components/InstallAppModal';
import { InspectorControls } from './components/InspectorControls';
import { parsePageRangeExpression } from './lib/pageRanges';
import { LightboxModal } from './components/LightboxModal';
import { MobileBottomSheet } from './components/MobileBottomSheet';
import { PageGrid } from './components/PageGrid';
import {
  StandaloneToolsWorkspace,
  type CompletedToolExport,
  type StandaloneToolSlug,
} from './components/StandaloneToolsWorkspace';
import { ToolHub } from './components/ToolHub';
import {
  VisualCanvasWorkspace,
  type CompletedExportFile,
  type SharedPdfHandoff,
  type VisualToolSlug,
} from './components/VisualCanvasWorkspace';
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
  OPENPDF_HOME_SEO,
  OPENPDF_SITE_ORIGIN,
  OPENPDF_TOOLS,
  buildToolPath,
  getToolMeta,
  isValidToolSlug,
  normalizeBasePath,
  resolveToolSlugFromUrl,
  type OpenPdfToolSlug,
} from './lib/openpdfCatalog';
import {
  exportSplitWorkspace,
  exportWorkspaceToImages,
  exportWorkspaceToPdf,
  importFilesIntoWorkspace,
  rotateAngle,
} from './lib/pdfEngine';
import {
  registerOpenPdfOnWindowAndWebMcp,
  registerOpenPdfUiBridge,
} from './lib/agentApi';
import { registerLaunchQueueFileConsumer, usePwaStatus } from './lib/pwa';
import { generateSampleFiles } from './lib/sampleFiles';
import { reorderArray } from './lib/touchReorder';
import { parseUrlDeepLinkParams } from './lib/urlDeepLinks';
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

declare global {
  interface Window {
    __OPENPDF_INITIAL_TOOL__?: string | null;
  }
}

const ACCEPT_FILE_TYPES =
  '.pdf,.jpg,.jpeg,.jfif,.png,.webp,.gif,.bmp,.tif,.tiff,.svg,.avif,.ico,.heic,.heif,application/pdf,image/*';

const LEGACY_GITHUB_ORIGIN = 'https://bennyhwanggggg.github.io';

const GRID_TOOL_SLUGS = new Set<OpenPdfToolSlug>([
  'merge-pdf',
  'organise-pdf',
  'jpg-to-pdf',
  'pdf-to-jpg',
  'split-pdf',
]);

const VISUAL_TOOL_SLUGS = new Set<OpenPdfToolSlug>([
  'crop-pdf',
  'edit-pdf',
  'sign-pdf',
  'redact-pdf',
]);

const MODE_TABS: readonly {
  mode: StudioMode;
  slug: OpenPdfToolSlug;
  shortLabel: string;
  fullLabel: string;
}[] = [
  { mode: 'organize', slug: 'organise-pdf', shortLabel: 'Organise', fullLabel: 'Organise & Merge' },
  { mode: 'img2pdf', slug: 'jpg-to-pdf', shortLabel: 'JPG → PDF', fullLabel: 'JPG to PDF' },
  { mode: 'pdf2img', slug: 'pdf-to-jpg', shortLabel: 'PDF → JPG', fullLabel: 'PDF to JPG' },
  { mode: 'split', slug: 'split-pdf', shortLabel: 'Split', fullLabel: 'Split PDF' },
];

const DEFAULT_PDF_OPTIONS: PdfExportOptions = {
  outputName: 'openpdf-document',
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
  outputName: 'openpdf-images',
  format: 'jpeg',
  dpi: 150,
  jpegQuality: 0.92,
  backgroundColor: '#ffffff',
  pageRangeFilter: '',
};

const DEFAULT_SPLIT_OPTIONS: SplitExportOptions = {
  outputName: 'openpdf-split',
  strategy: 'custom-ranges',
  rangeExpression: '1',
  mergeRangesIntoSinglePdf: true,
  everyNPages: 1,
};

function slugToStudioMode(slug: OpenPdfToolSlug | null): StudioMode {
  if (slug === 'jpg-to-pdf') return 'img2pdf';
  if (slug === 'pdf-to-jpg') return 'pdf2img';
  if (slug === 'split-pdf') return 'split';
  return 'organize';
}

function getInitialTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved =
      window.localStorage.getItem('openpdf-theme') ||
      window.localStorage.getItem('pdf-studio-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore storage errors
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function detectInitialToolSlug(baseUrl: string): OpenPdfToolSlug | null {
  if (typeof window === 'undefined') return null;
  const fromUrl = resolveToolSlugFromUrl(
    window.location.pathname,
    window.location.search,
    baseUrl,
  );
  if (fromUrl) return fromUrl;
  const preloaded = window.__OPENPDF_INITIAL_TOOL__;
  if (typeof preloaded === 'string' && isValidToolSlug(preloaded)) {
    return preloaded;
  }
  return null;
}

function syncDynamicSeoHead(slug: OpenPdfToolSlug | null, baseUrl: string): void {
  if (typeof document === 'undefined') return;
  const normalizedBase = normalizeBasePath(baseUrl);
  const siteOrigin = normalizedBase === '/' ? OPENPDF_SITE_ORIGIN : LEGACY_GITHUB_ORIGIN;
  const meta = slug ? getToolMeta(slug) : undefined;
  const title = meta ? meta.seoTitle : OPENPDF_HOME_SEO.title;
  const description = meta ? meta.seoDescription : OPENPDF_HOME_SEO.description;
  const canonicalUrl = `${siteOrigin}${buildToolPath(slug, normalizedBase)}`;

  document.title = title;

  let descEl = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!descEl) {
    descEl = document.createElement('meta');
    descEl.setAttribute('name', 'description');
    document.head.appendChild(descEl);
  }
  descEl.setAttribute('content', description);

  let canonEl = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonEl) {
    canonEl = document.createElement('link');
    canonEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonEl);
  }
  canonEl.setAttribute('href', canonicalUrl);
}

export const App: React.FC = () => {
  const baseUrl = normalizeBasePath(import.meta.env.BASE_URL || '/');
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [activeTool, setActiveTool] = useState<OpenPdfToolSlug | null>(() =>
    detectInitialToolSlug(baseUrl),
  );
  const [mode, setMode] = useState<StudioMode>(() =>
    slugToStudioMode(detectInitialToolSlug(baseUrl)),
  );
  const [history, setHistory] = useState<HistoryState>(createInitialHistoryState);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [previewPageId, setPreviewPageId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [agentModeView, setAgentModeView] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? parseUrlDeepLinkParams(window.location.search).agentMode
      : false,
  );
  const [toolSwitcherOpen, setToolSwitcherOpen] = useState(false);
  const [switcherFilter, setSwitcherFilter] = useState('');

  const pwa = usePwaStatus();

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
  const [, setIsViewportDragOver] = useState(false);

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
    [pages, previewPageId],
  );

  const sharedFirstPdf = useMemo<SharedPdfHandoff | null>(() => {
    const found = documents.find((d) => d.format === 'pdf');
    return found ? { id: found.id, name: found.name, bytes: found.bytes } : null;
  }, [documents]);

  useEffect(() => {
    syncDynamicSeoHead(activeTool, baseUrl);
  }, [activeTool, baseUrl]);

  useEffect(() => {
    const onPopState = () => {
      const resolved = detectInitialToolSlug(baseUrl);
      setActiveTool(resolved);
      if (resolved && GRID_TOOL_SLUGS.has(resolved)) {
        setMode(slugToStudioMode(resolved));
      }
      setAgentModeView(parseUrlDeepLinkParams(window.location.search).agentMode);
      setMobileSheetOpen(false);
      setToolSwitcherOpen(false);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [baseUrl]);

  const navigateToTool = useCallback(
    (nextSlug: OpenPdfToolSlug | null) => {
      setActiveTool(nextSlug);
      if (nextSlug && GRID_TOOL_SLUGS.has(nextSlug)) {
        setMode(slugToStudioMode(nextSlug));
      }
      setExportError(null);
      setLastExport(null);
      setMobileSheetOpen(false);
      setToolSwitcherOpen(false);
      if (typeof window !== 'undefined') {
        const nextPath = buildToolPath(nextSlug, baseUrl);
        if (window.location.pathname !== nextPath) {
          try {
            window.history.pushState({ tool: nextSlug }, '', nextPath);
          } catch {
            // ignore sandboxed history errors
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

  const handleInstallAppClick = useCallback(async () => {
    if (pwa.canPromptInstall) {
      const outcome = await pwa.triggerInstallPrompt();
      if (outcome !== 'unavailable') {
        return;
      }
    }
    setInstallModalOpen(true);
  }, [pwa]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('openpdf-theme', theme);
      window.localStorage.setItem('pdf-studio-theme', theme);
    } catch {
      // ignore
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0f172a' : '#4f46e5');
    }
  }, [theme]);

  useEffect(() => {
    return () => {
      revokeBlobUrls(collectAllHistoryBlobUrls(historyRef.current));
    };
  }, []);

  useEffect(() => {
    if (!mobileSheetOpen && !installModalOpen && !toolSwitcherOpen && previewPage === null) {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && toolSwitcherOpen) {
        setToolSwitcherOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [mobileSheetOpen, installModalOpen, toolSwitcherOpen, previewPage]);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileSheetOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
      toastSpec?: { message: string; canUndo?: boolean },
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
    [previewPageId],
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
          : null,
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
          : null,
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
    async (incomingFiles: FileList | File[], options?: { autoRouteFromHub?: boolean }) => {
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

          if (historyRef.current.present.pages.length === 0 && result.pages.length > 1) {
            setSplitOptions((prev) => ({
              ...prev,
              rangeExpression: `1-${Math.min(2, result.pages.length)}`,
            }));
          }

          const firstStem = result.documents[0]?.name.replace(/\.[^.]+$/, '');
          if (firstStem && historyRef.current.present.pages.length === 0) {
            setPdfOptions((prev) =>
              prev.outputName === 'openpdf-document' ? { ...prev, outputName: firstStem } : prev,
            );
            setImageOptions((prev) =>
              prev.outputName === 'openpdf-images' ? { ...prev, outputName: firstStem } : prev,
            );
            setSplitOptions((prev) =>
              prev.outputName === 'openpdf-split'
                ? { ...prev, outputName: `${firstStem}-split` }
                : prev,
            );
          }

          commitWorkspaceChange(
            `Added ${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'}`,
            nextPages,
            nextDocs,
          );

          if (options?.autoRouteFromHub && activeTool === null) {
            navigateToTool('organise-pdf');
          }
        }
      } finally {
        setIsImporting(false);
        setProgressText(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [activeTool, commitWorkspaceChange, navigateToTool],
  );

  useEffect(() => {
    registerLaunchQueueFileConsumer((launchedFiles) => {
      void handleFilesSelected(launchedFiles, { autoRouteFromHub: activeTool === null });
    });
  }, [activeTool, handleFilesSelected]);

  const handleSyncSharedPdf = useCallback(
    async (file: File) => {
      if (
        historyRef.current.present.documents.some(
          (d) => d.format === 'pdf' && d.name === file.name,
        )
      ) {
        return;
      }
      await handleFilesSelected([file]);
    },
    [handleFilesSelected],
  );

  const handleLoadSampleFiles = useCallback(async () => {
    setIsImporting(true);
    setProgressText('Generating sample PDF, SVG & PNG files…');
    try {
      const sampleFiles = await generateSampleFiles();
      await handleFilesSelected(sampleFiles, { autoRouteFromHub: activeTool === null });
    } finally {
      setIsImporting(false);
      setProgressText(null);
    }
  }, [activeTool, handleFilesSelected]);

  const didAutoSampleRef = useRef(false);
  useEffect(() => {
    if (didAutoSampleRef.current || typeof window === 'undefined') return;
    const deep = parseUrlDeepLinkParams(window.location.search);
    if (deep.ranges) {
      setSplitOptions((prev) => ({ ...prev, customRanges: deep.ranges! }));
      setImageOptions((prev) => ({ ...prev, pageRangeFilter: deep.ranges! }));
    }
    if (deep.outputName) {
      setPdfOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
      setImageOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
      setSplitOptions((prev) => ({ ...prev, outputName: deep.outputName! }));
    }
    if (deep.sample) {
      didAutoSampleRef.current = true;
      void handleLoadSampleFiles();
    }
  }, [handleLoadSampleFiles]);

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
        navigateToTool(slug);
      },
      loadSample: async (slug) => {
        if (slug !== undefined && slug !== activeTool) {
          navigateToTool(slug);
        }
        await handleLoadSampleFiles();
        return {
          ok: true,
          tool: slug ?? activeTool ?? 'merge-pdf',
          pageCount: historyRef.current.present.pages.length,
        };
      },
      getState: () => ({
        activeTool,
        status: agentStatus,
        pageCount: pages.length,
        lastExportFilename: lastExport?.filename ?? null,
      }),
    });
    return () => {
      registerOpenPdfUiBridge(null);
    };
  }, [activeTool, agentStatus, handleLoadSampleFiles, lastExport, navigateToTool, pages.length]);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleReorder = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const reordered = reorderArray(pages, fromIndex, toIndex);
      commitWorkspaceChange(`Moved page ${fromIndex + 1} to ${toIndex + 1}`, reordered, documents);
    },
    [pages, documents, commitWorkspaceChange],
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
    [pages, documents, commitWorkspaceChange],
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
    [pages, documents, commitWorkspaceChange],
  );

  const handleInsertBlankAfter = useCallback(
    async (afterIndex: number) => {
      const blankDoc = await PDFDocument.create();
      blankDoc.addPage([595.28, 841.89]);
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
    [pages, documents, commitWorkspaceChange],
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
    [pages, documents, commitWorkspaceChange],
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
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const recordCompletedBytesExport = useCallback(
    (bytes: Uint8Array, filename: string, mimeType: string, summary: string) => {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], { type: mimeType });
      setLastExport({
        filename,
        mimeType,
        blob,
        sizeBytes: bytes.byteLength,
        itemCount: 1,
        summary,
        createdAtMs: Date.now(),
      });
      setExportError(null);
      setToast(null);
      triggerBrowserDownload(blob, filename);
    },
    [],
  );

  const handleVisualExportComplete = useCallback(
    (completed: CompletedExportFile) => {
      recordCompletedBytesExport(
        completed.bytes,
        completed.filename,
        completed.mimeType,
        completed.detail || 'Processed locally',
      );
    },
    [recordCompletedBytesExport],
  );

  const handleStandaloneExportComplete = useCallback(
    (completed: CompletedToolExport) => {
      recordCompletedBytesExport(
        completed.bytes,
        completed.filename,
        completed.mimeType,
        completed.summary,
      );
    },
    [recordCompletedBytesExport],
  );

  const handleExport = useCallback(async () => {
    if (pages.length === 0 || isExporting) return;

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
      setToast(null);
      triggerBrowserDownload(artifact.blob, artifact.filename);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Export failed. Check your settings and try again.',
      );
    } finally {
      setIsExporting(false);
      setProgressText(null);
    }
  }, [pages, documents, mode, imageOptions, splitOptions, pdfOptions, selectedIds, isExporting]);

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

  const activeModeTab = MODE_TABS.find((t) => t.mode === mode) ?? MODE_TABS[0];
  const activeToolMeta = activeTool ? getToolMeta(activeTool) : undefined;
  const isGridTool = activeTool !== null && GRID_TOOL_SLUGS.has(activeTool);
  const isVisualTool = activeTool !== null && VISUAL_TOOL_SLUGS.has(activeTool);
  const isStandaloneTool =
    activeTool !== null && !GRID_TOOL_SLUGS.has(activeTool) && !VISUAL_TOOL_SLUGS.has(activeTool);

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
    mode === 'pdf2img' ? 'Export JPG' : mode === 'split' ? 'Split PDF' : 'Export PDF';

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

  const filteredSwitcherTools = useMemo(() => {
    const q = switcherFilter.trim().toLowerCase();
    if (!q) return OPENPDF_TOOLS;
    return OPENPDF_TOOLS.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((kw) => kw.includes(q)),
    );
  }, [switcherFilter]);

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
      void handleFilesSelected(e.dataTransfer.files, { autoRouteFromHub: activeTool === null });
    }
  };

  const hubHref = buildToolPath(null, baseUrl);

  return (
    <div
      onDragEnter={handleShellDragEnter}
      onDragOver={handleShellDragOver}
      onDragLeave={handleShellDragLeave}
      onDrop={handleShellDrop}
      className="app-shell flex flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100"
    >
      <input
        ref={fileInputRef}
        data-testid="studio-file-input"
        type="file"
        multiple
        accept={ACCEPT_FILE_TYPES}
        onChange={(e) => {
          if (e.target.files) {
            void handleFilesSelected(e.target.files, { autoRouteFromHub: activeTool === null });
          }
        }}
        className="sr-only"
      />

      {/* Strictly Single-Line Top Header (`<= 56px` at 320x568!) */}
      <header
        data-testid="studio-header"
        className="safe-header app-chrome-noselect sticky top-0 z-30 border-b border-slate-200/80 bg-white/92 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-900/92"
      >
        <div className="studio-header-inner mx-auto flex max-w-7xl items-center justify-between gap-1 py-1.5 sm:gap-3 sm:py-2">
          <div className="flex min-w-0 items-center gap-1 sm:gap-2">
            <a
              href={hubHref}
              data-testid="brand-home-link"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  navigateToTool(null);
                }
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none sm:h-10"
            >
              <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white shadow-xs min-[370px]:flex sm:h-9 sm:w-9">
                <Layers className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
              </span>
              <span
                data-testid="brand-title"
                className="text-sm font-extrabold tracking-tight whitespace-nowrap text-slate-900 dark:text-white sm:text-base"
              >
                OpenPDF
              </span>
            </a>

            {activeToolMeta ? (
              <>
                <a
                  href={hubHref}
                  data-testid="btn-all-tools"
                  onClick={(e) => {
                    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                      e.preventDefault();
                      navigateToTool(null);
                    }
                  }}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs font-semibold whitespace-nowrap text-slate-700 hover:bg-slate-100 sm:h-10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">All Tools</span>
                  <span className="sm:hidden">Hub</span>
                </a>

                <button
                  type="button"
                  data-testid="btn-quick-tool-switcher"
                  onClick={() => setToolSwitcherOpen(true)}
                  aria-expanded={toolSwitcherOpen}
                  aria-haspopup="dialog"
                  className="inline-flex h-9 min-w-0 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50/80 px-2 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:h-10 sm:px-2.5 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <span className="max-w-[76px] truncate sm:max-w-[150px]">
                    {activeToolMeta.shortLabel}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </>
            ) : pwa.isOnline ? (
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

          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
            {!pwa.isStandalone && (
              <button
                type="button"
                data-testid="install-app-button"
                onClick={() => {
                  void handleInstallAppClick();
                }}
                aria-label="Install OpenPDF App"
                title="Install OpenPDF App for 100% offline use"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50/90 text-indigo-700 transition hover:bg-indigo-100 sm:h-10 sm:w-auto sm:gap-1.5 sm:px-3 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-200"
              >
                <MonitorDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden text-xs font-semibold sm:inline">Install App</span>
              </button>
            )}

            {(isGridTool || pages.length > 0) && (
              <>
                <button
                  type="button"
                  data-testid="undo-button"
                  disabled={!canUndo}
                  onClick={handleUndo}
                  aria-label={canUndo ? `Undo (${history.present.label})` : 'Undo'}
                  className="hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 sm:inline-flex sm:h-10 sm:w-auto sm:px-2.5 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden text-xs font-semibold lg:ml-1.5 lg:inline">Undo</span>
                </button>

                <button
                  type="button"
                  data-testid="redo-button"
                  disabled={!canRedo}
                  onClick={handleRedo}
                  aria-label={canRedo ? `Redo (${history.future[0]?.label})` : 'Redo'}
                  className="hidden h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 disabled:opacity-35 sm:inline-flex sm:h-10 sm:w-auto sm:px-2.5 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Redo2 className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden text-xs font-semibold lg:ml-1.5 lg:inline">Redo</span>
                </button>
              </>
            )}

            {isGridTool && pages.length > 0 && (
              <button
                type="button"
                data-testid="header-add-files"
                onClick={openFilePicker}
                className="hidden h-10 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 md:inline-flex"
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
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-700 transition hover:bg-slate-100 sm:h-10 sm:w-10 dark:border-slate-700/80 dark:bg-slate-800 dark:text-slate-200"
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

      {/* Secondary Tool Bar Below `<header>` so `<header>` stays strictly <= 56px */}
      {(isGridTool || isVisualTool) && (
        <div className="safe-main-x app-chrome-noselect border-b border-slate-200/80 bg-white/85 py-1.5 backdrop-blur-xs dark:border-slate-800/80 dark:bg-slate-900/85">
          <div className="studio-header-modes mx-auto max-w-7xl space-y-1.5">
            {isGridTool && (
              <nav
                aria-label="Conversion workflow mode"
                data-testid="mode-switcher"
                className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-100/95 p-1 dark:bg-slate-800/90"
              >
                {MODE_TABS.map((tab) => {
                  const active = mode === tab.mode;
                  return (
                    <button
                      key={tab.mode}
                      type="button"
                      data-testid={`mode-tab-${tab.mode}`}
                      aria-pressed={active}
                      onClick={() => {
                        setMode(tab.mode);
                        navigateToTool(tab.slug);
                      }}
                      className={`studio-mode-tab flex min-h-[38px] min-w-0 items-center justify-center rounded-xl px-1 py-1.5 text-center text-[11px] font-semibold whitespace-nowrap transition sm:min-h-[40px] sm:px-3 sm:text-xs ${
                        active
                          ? 'bg-white text-rose-600 shadow-xs dark:bg-rose-600 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <span className="truncate sm:hidden">{tab.shortLabel}</span>
                      <span className="hidden truncate sm:inline">{tab.fullLabel}</span>
                    </button>
                  );
                })}
              </nav>
            )}

            {isVisualTool && !toolSwitcherOpen && (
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
                  const active = activeTool === item.slug;
                  return (
                    <button
                      key={item.slug}
                      type="button"
                      data-testid={`switcher-tool-${item.slug}`}
                      aria-pressed={active}
                      onClick={() => navigateToTool(item.slug)}
                      className={`studio-mode-tab flex min-h-[36px] min-w-0 items-center justify-center rounded-xl px-1 py-1 text-center text-[11px] font-semibold whitespace-nowrap transition sm:min-h-[38px] sm:px-3 sm:text-xs ${
                        active
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      <span className="truncate sm:hidden">{item.short}</span>
                      <span className="hidden truncate sm:inline">{item.full}</span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <main
        id="main-content"
        data-agent-workspace="openpdf"
        data-agent-ready="true"
        data-agent-tool={activeTool ?? 'hub'}
        data-agent-status={agentStatus}
        className="safe-main-x workspace-scroll-clearance mx-auto w-full max-w-7xl flex-1 pt-4 sm:pt-6"
      >
        {agentModeView && (
          <section
            data-testid="agent-mode-view"
            aria-label="OpenPDF Agent Mode Reference"
            className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                OpenPDF Agent Mode (`?mode=agent`) — 17 Client-Side Tools Ready
              </h2>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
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
              <code className="font-mono">await window.openpdf.run(slug, params)</code>
            </p>
          </section>
        )}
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

        {progressText && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-200"
          >
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-rose-600 dark:bg-rose-400" />
            <span>{progressText}</span>
          </div>
        )}

        {(issues.length > 0 || exportError) && (
          <div className="mb-4 space-y-2.5" role="alert" data-testid="error-banner-region">
            {exportError && (
              <div
                data-testid="export-error-alert"
                className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-900 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-100"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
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
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-rose-700 hover:bg-rose-100 dark:text-rose-300"
                >
                  <X className="h-4 w-4" />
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
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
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
                  onClick={() => setIssues((prev) => prev.filter((item) => item.id !== issue.id))}
                  aria-label={`Dismiss notice for ${issue.filename}`}
                  className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-xl text-amber-800 hover:bg-amber-200/60 dark:text-amber-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Unified Export Ready Banner + Native iOS Mobile Safari Share Sheet across ALL 17 Tools */}
        {lastExport && (
          <section
            data-testid="export-ready-banner"
            data-agent-result="export-ready"
            data-agent-filename={lastExport.filename}
            data-agent-result-bytes={lastExport.sizeBytes}
            aria-label="Export Ready"
            className="mb-4 rounded-2xl border border-emerald-300/90 bg-emerald-50/95 p-3.5 shadow-2xs dark:border-emerald-900/70 dark:bg-emerald-950/45 sm:p-4"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-extrabold text-emerald-950 sm:text-sm dark:text-emerald-100">
                        Export Ready
                      </span>
                      <span className="rounded-full bg-emerald-200/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-200">
                        {formatBytes(lastExport.sizeBytes)}
                      </span>
                    </div>
                    <p className="truncate text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      {lastExport.filename} · {lastExport.summary}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLastExport(null)}
                  aria-label="Dismiss export banner"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-emerald-800 hover:bg-emerald-200/60 sm:hidden dark:text-emerald-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 items-center gap-2 sm:flex">
                <button
                  type="button"
                  data-testid="export-download-again"
                  onClick={() => triggerBrowserDownload(lastExport.blob, lastExport.filename)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white shadow-xs transition hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4 shrink-0" />
                  <span>Download Again</span>
                </button>

                <button
                  type="button"
                  data-testid="export-share-button"
                  onClick={() => void handleShareLastExport()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-emerald-400/80 bg-white px-3.5 py-2 text-xs font-bold whitespace-nowrap text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-700 dark:bg-slate-900 dark:text-emerald-200"
                >
                  <Share2 className="h-4 w-4 shrink-0" />
                  <span>{canNativeShareLastExport ? 'Share / Save' : 'Share File'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setLastExport(null)}
                  aria-label="Dismiss export banner"
                  className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-emerald-700 hover:bg-emerald-200/50 sm:inline-flex dark:text-emerald-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* 1. OPENPDF ALL-TOOLS HUB */}
        {activeTool === null && (
          <ToolHub
            baseUrl={baseUrl}
            isImporting={isImporting}
            isStandalone={pwa.isStandalone}
            isOnline={pwa.isOnline}
            offlineReady={pwa.offlineReady}
            onSelectTool={(slug) => navigateToTool(slug)}
            onOpenFilePicker={openFilePicker}
            onLoadSampleFiles={() => void handleLoadSampleFiles()}
            onInstallApp={() => void handleInstallAppClick()}
          />
        )}

        {/* 2. GRID WORKSPACE TOOLS */}
        {isGridTool && (
          <>
            {pages.length === 0 ? (
              <div className="mx-auto my-2 max-w-3xl rounded-3xl border-2 border-dashed border-slate-300 bg-white p-6 text-center shadow-xs sm:p-10 dark:border-slate-700 dark:bg-slate-900">
                <h1
                  data-testid="hero-tool-heading"
                  className="text-xl font-extrabold text-slate-900 sm:text-3xl dark:text-white"
                >
                  {activeToolMeta?.name}
                </h1>
                <p className="mx-auto mt-2 max-w-xl text-xs text-slate-600 sm:text-sm dark:text-slate-400">
                  {activeToolMeta?.description}
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    data-testid="choose-files-cta"
                    disabled={isImporting}
                    onClick={openFilePicker}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-rose-700"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Choose PDFs or Images</span>
                  </button>
                  <button
                    type="button"
                    data-testid="load-sample-cta"
                    disabled={isImporting}
                    onClick={() => void handleLoadSampleFiles()}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-2xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  >
                    <Sparkles className="h-4 w-4 text-amber-500" />
                    <span>Load Sample PDF</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]">
                <div className="min-w-0 space-y-3.5">
                  <h1 className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl">
                    {activeToolMeta?.name}
                  </h1>

                  <div
                    data-testid="workspace-toolbar"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white px-3 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span
                        data-testid="workspace-page-count"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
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
                          if (selectedIds.size === pages.length) setSelectedIds(new Set());
                          else setSelectedIds(new Set(pages.map((p) => p.id)));
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 sm:min-h-[38px] sm:px-2.5 sm:text-xs"
                      >
                        <CheckSquare className="h-3.5 w-3.5 shrink-0" />
                        <span>{selectedIds.size === pages.length ? 'None' : 'Select All'}</span>
                      </button>

                      <button
                        type="button"
                        data-testid="batch-rotate-button"
                        onClick={handleRotateSelectedOrAll}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 sm:min-h-[38px] sm:px-2.5 sm:text-xs"
                      >
                        <RotateCw className="h-3.5 w-3.5 shrink-0" />
                        <span>{selectedIds.size > 0 ? 'Rotate' : 'Rotate All'}</span>
                      </button>

                      {selectedIds.size > 0 && (
                        <button
                          type="button"
                          data-testid="batch-delete-selected"
                          onClick={handleDeleteSelected}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 sm:min-h-[38px] sm:px-2.5 sm:text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Delete ({selectedIds.size})</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid="clear-workspace-button"
                        onClick={handleClearWorkspace}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-xl px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 sm:min-h-[38px] sm:px-2.5 sm:text-xs"
                      >
                        <Trash2 className="h-3.5 w-3.5 shrink-0" />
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
                    onAddMoreFiles={openFilePicker}
                  />
                </div>

                {!mobileSheetOpen && (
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
                          onClick={() => void handleExport()}
                          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-bold text-white shadow-sm hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Download className="h-4 w-4 shrink-0" />
                          <span>{isExporting ? 'Processing Locally…' : fullExportLabel}</span>
                        </button>
                      </div>
                    </div>
                  </aside>
                )}
              </div>
            )}
          </>
        )}

        {/* 3. VISUAL CANVAS TOOLS (PR #16 WYSIWYG Edit/Sign/Crop/Redact Studios!) */}
        {isVisualTool && activeTool && (
          <VisualCanvasWorkspace
            toolSlug={activeTool as VisualToolSlug}
            initialPdf={sharedFirstPdf}
            onSyncSharedPdf={handleSyncSharedPdf}
            onExportComplete={handleVisualExportComplete}
            onToast={(type, title) => {
              if (type === 'error') {
                setExportError(title);
              }
            }}
          />
        )}

        {/* 4. STANDALONE TOOLS (Compress, Unlock, Scanner, HTML to PDF, Compare, Rotate, Page Numbers, Watermark) */}
        {isStandaloneTool && activeTool && (
          <StandaloneToolsWorkspace
            toolSlug={activeTool as StandaloneToolSlug}
            initialPdf={sharedFirstPdf}
            sharedWorkspacePageCount={pages.length}
            onSyncSharedPdf={handleSyncSharedPdf}
            onExportComplete={handleStandaloneExportComplete}
            onError={(msg) => setExportError(msg)}
          />
        )}

        {/* Tool-Specific Crawlable FAQ & Internal Links */}
        {activeToolMeta && (
          <section
            aria-label={`${activeToolMeta.name} Frequently Asked Questions`}
            className="mt-10 space-y-6 border-t border-slate-200/80 pt-8 dark:border-slate-800"
          >
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                {activeToolMeta.name} — FAQ
              </h2>
              <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
                {activeToolMeta.faqs.map((faq) => (
                  <details key={faq.question} className="py-2.5">
                    <summary className="cursor-pointer text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                      {faq.question}
                    </summary>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {faq.answer}
                    </p>
                  </details>
                ))}
              </div>
            </div>

            <nav aria-label="Explore All 17 OpenPDF Tools">
              <h2 className="mb-2 text-xs font-extrabold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Explore All 17 Free OpenPDF Tools
              </h2>
              <div className="flex flex-wrap gap-1.5">
                {OPENPDF_TOOLS.map((t) => (
                  <a
                    key={t.slug}
                    href={buildToolPath(t.slug, baseUrl)}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        navigateToTool(t.slug);
                      }
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      t.slug === activeTool
                        ? 'border-rose-600 bg-rose-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {t.name}
                  </a>
                ))}
              </div>
            </nav>
          </section>
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="action-toast"
          className="safe-toast-offset pointer-events-none fixed right-0 left-0 z-35 flex justify-center"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md">
            <span className="truncate">{toast.message}</span>
            {toast.canUndo && canUndo && (
              <button
                type="button"
                data-testid="toast-undo-button"
                onClick={handleUndo}
                className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg bg-rose-500 px-2.5 py-1 text-xs font-bold text-white hover:bg-rose-400"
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
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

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
              className="inline-flex min-h-[34px] shrink-0 items-center rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white hover:bg-indigo-500"
            >
              Update
            </button>
          </div>
        </div>
      )}

      {isGridTool && pages.length > 0 && (
        <div
          data-testid="mobile-action-dock"
          className="safe-dock fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200/90 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="mx-auto flex max-w-2xl items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              data-testid="mobile-add-button"
              onClick={openFilePicker}
              aria-label="Add more files"
              className="studio-mobile-dock-btn inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold whitespace-nowrap text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 sm:px-3.5"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Add</span>
            </button>

            <button
              type="button"
              data-testid="mobile-options-trigger"
              onClick={() => setMobileSheetOpen(true)}
              aria-label={`Configure export options (${mobilePresetBadge})`}
              className="studio-mobile-dock-btn inline-flex min-h-[46px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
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
              onClick={() => void handleExport()}
              className="studio-mobile-dock-btn inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-rose-600 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-white shadow-sm hover:bg-rose-700 disabled:opacity-50 sm:px-5 sm:text-sm"
            >
              <Download className="h-4 w-4 shrink-0" />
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
        onExportFromSheet={() => void handleExport()}
      />

      {toolSwitcherOpen && (
        <div
          data-testid="quick-tool-switcher-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Switch OpenPDF Tool"
          onClick={() => setToolSwitcherOpen(false)}
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 backdrop-blur-xs sm:items-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="safe-sheet-bottom flex max-h-[86dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-3xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3.5 sm:px-6 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Switch OpenPDF Tool
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {sharedFirstPdf
                    ? `Loaded PDF "${sharedFirstPdf.name}" carries over automatically!`
                    : 'All 17 tools execute 100% locally in your browser.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setToolSwitcherOpen(false)}
                aria-label="Close tool switcher"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-slate-100 px-4 py-2.5 sm:px-6 dark:border-slate-800">
              <input
                type="search"
                value={switcherFilter}
                onChange={(e) => setSwitcherFilter(e.target.value)}
                placeholder="Filter 17 tools (sign, compress, redact, scan...)"
                aria-label="Filter OpenPDF tools"
                className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-base lg:text-sm dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="grid flex-1 grid-cols-2 gap-2 overflow-y-auto p-4 sm:grid-cols-3 sm:gap-2.5 sm:p-6">
              {filteredSwitcherTools.map((t) => {
                const selected = t.slug === activeTool;
                return (
                  <a
                    key={t.slug}
                    href={buildToolPath(t.slug, baseUrl)}
                    data-testid={`switcher-tool-${t.slug}`}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        setSwitcherFilter('');
                        navigateToTool(t.slug);
                      }
                    }}
                    className={`flex min-h-14 flex-col justify-center rounded-2xl border p-3 transition ${
                      selected
                        ? 'border-rose-500 bg-rose-50/90 ring-2 ring-rose-500/30 dark:border-rose-400 dark:bg-rose-500/15'
                        : 'border-slate-200 bg-white hover:border-rose-300 dark:border-slate-800 dark:bg-slate-950/60'
                    }`}
                  >
                    <span style={{ color: t.accent }} className="text-xs font-extrabold">
                      {t.name}
                    </span>
                    <span className="mt-0.5 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                      {t.description}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <InstallAppModal
        open={installModalOpen}
        platform={pwa.platform}
        isOnline={pwa.isOnline}
        offlineReady={pwa.offlineReady}
        canPromptInstall={pwa.canPromptInstall}
        onTriggerNativeInstall={pwa.triggerInstallPrompt}
        onClose={() => setInstallModalOpen(false)}
      />

      <LightboxModal
        pages={pages}
        documents={documents}
        activePageId={previewPageId}
        onSelectPageId={setPreviewPageId}
        onRotatePage={handleRotatePage}
        onDeletePage={handleDeletePage}
      />
    </div>
  );
};

export default App;
