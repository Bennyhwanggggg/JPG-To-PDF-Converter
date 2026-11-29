import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { DocumentGrid } from './components/DocumentGrid';
import { DropZoneHero } from './components/DropZoneHero';
import { Header } from './components/Header';
import { LightboxModal } from './components/LightboxModal';
import { INTERNAL_CARD_DRAG_MIME, PageGrid } from './components/PageGrid';
import {
  RenderedImagesGallery,
  SplitOutputsPanel,
} from './components/RenderedImagesGallery';
import { SettingsSidebar } from './components/SettingsSidebar';
import { ShortcutsModal } from './components/ShortcutsModal';
import { ToastStack } from './components/ToastStack';
import { WorkspaceToolbar } from './components/WorkspaceToolbar';
import { triggerBrowserDownload } from './lib/download';
import { translateStudioFileError } from './lib/errors';
import {
  decodeImageFile,
  isPdfBytes,
  revokeUnusedPageBlobUrls,
} from './lib/imageCodecs';
import { formatIndicesAsRange, parseSelectionRange } from './lib/pageRanges';
import {
  buildPdfFromPages,
  bundleFilesAsZip,
  exportPagesToImages,
  inspectPdfDocument,
  sanitizeFilenameStem,
  splitWorkspacePages,
} from './lib/pdfEngine';
import { generateSampleStudioFiles } from './lib/sampleFiles';
import {
  createUid,
  duplicatePageById,
  hasInterleavedPages,
  insertBlankPage,
  moveArrayItem,
  reorderDocumentsAndPages,
  rotatePagesByIds,
  sortWorkspaceItems,
} from './lib/workspaceOps';
import type {
  OrganizeViewMode,
  PdfExportSettings,
  PdfToImagesSettings,
  RenderedImageOutput,
  SplitOutputFile,
  SplitSettings,
  StudioDocument,
  StudioPageItem,
  ToastMessage,
  ToolMode,
} from './types/studio';

const ACCEPTED_FILE_TYPES =
  '.pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg,.avif,.tif,.tiff,.ico,application/pdf,image/*';

async function readFileBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === 'function') {
    const buf = await file.arrayBuffer();
    if (buf && buf.byteLength > 0) {
      return new Uint8Array(buf);
    }
  }
  return new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = reader.result;
      resolve(res instanceof ArrayBuffer ? new Uint8Array(res) : new Uint8Array(0));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsArrayBuffer(file);
  });
}

function getInitialDarkTheme(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.documentElement.classList.contains('dark')) return true;
  try {
    const saved = localStorage.getItem('pdf-studio-theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // ignore storage restriction
  }
  return Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTool, setActiveTool] = useState<ToolMode>('organize');
  const [viewMode, setViewMode] = useState<OrganizeViewMode>('pages');
  const [isDark, setIsDark] = useState<boolean>(getInitialDarkTheme);

  const [documents, setDocuments] = useState<StudioDocument[]>([]);
  const [pages, setPages] = useState<StudioPageItem[]>([]);
  const latestPagesRef = useRef<StudioPageItem[]>([]);
  latestPagesRef.current = pages;

  useEffect(() => {
    return () => {
      revokeUnusedPageBlobUrls(latestPagesRef.current, []);
    };
  }, []);
  const [imagesOnlyInImgMode, setImagesOnlyInImgMode] = useState<boolean>(true);

  const [pdfSettings, setPdfSettings] = useState<PdfExportSettings>({
    pageSize: 'a4',
    orientation: 'auto',
    margin: 'small',
    imageFit: 'contain',
    backgroundColor: '#ffffff',
    jpegQuality: 0.88,
    compressImages: false,
    pageNumberPosition: 'none',
    pageNumberFormat: 'n-of-total',
    watermarkText: '',
    watermarkOpacity: 0.18,
    outputFilename: 'studio-merged',
    title: '',
    author: '',
  });

  const [imgExportSettings, setImgExportSettings] = useState<PdfToImagesSettings>({
    format: 'png',
    dpi: 150,
    quality: 0.92,
    rangeInput: '',
    zipFilename: 'pdf-pages-images',
  });

  const [splitSettings, setSplitSettings] = useState<SplitSettings>({
    mode: 'extract-selected',
    rangeInput: '1-2, 3',
    everyN: 2,
    outputPrefix: 'split-document',
  });

  const [renderedImages, setRenderedImages] = useState<RenderedImageOutput[]>([]);
  const [splitOutputs, setSplitOutputs] = useState<{
    outputs: SplitOutputFile[];
    zipBytes?: Uint8Array;
  }>({ outputs: [] });

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const documentsById = useMemo(() => {
    const map = new Map<string, StudioDocument>();
    for (const doc of documents) {
      map.set(doc.id, doc);
    }
    return map;
  }, [documents]);

  const selectedCount = useMemo(
    () => pages.reduce((acc, p) => acc + (p.selected ? 1 : 0), 0),
    [pages],
  );

  const imagePageCount = useMemo(
    () => pages.reduce((acc, p) => acc + (p.kind === 'image' ? 1 : 0), 0),
    [pages],
  );

  const interleaved = useMemo(() => hasInterleavedPages(pages), [pages]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, detail?: string) => {
      const id = createUid('toast');
      setToasts((prev) => [...prev.slice(-4), { id, type, title, detail }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    [],
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setIsDark((prev) => {
      const next = !prev;
      const root = document.documentElement;
      const meta = document.querySelector('meta[name="color-scheme"]');
      root.classList.toggle('dark', next);
      root.dataset.theme = next ? 'dark' : 'light';
      if (meta) {
        meta.setAttribute('content', next ? 'dark' : 'light');
      }
      try {
        localStorage.setItem('pdf-studio-theme', next ? 'dark' : 'light');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const ingestFiles = useCallback(
    async (incomingFiles: File[] | FileList) => {
      const fileArray = Array.from(incomingFiles);
      if (fileArray.length === 0) return;

      setIsBusy(true);
      setProgressLabel(`Loading ${fileArray.length} file(s)…`);

      const newDocs: StudioDocument[] = [];
      const newPages: StudioPageItem[] = [];
      const errors: string[] = [];

      for (let fIdx = 0; fIdx < fileArray.length; fIdx++) {
        const file = fileArray[fIdx];
        setProgressLabel(`Reading ${file.name} (${fIdx + 1}/${fileArray.length})…`);

        try {
          const bytes = await readFileBytes(file);
          if (bytes.byteLength === 0) {
            const hint = file.name.toLowerCase().endsWith('.pdf') ? 'pdf' : 'image';
            throw translateStudioFileError(new Error('Empty 0-byte file'), file.name, hint);
          }

          if (isPdfBytes(bytes, file.name)) {
            const inspected = await inspectPdfDocument(bytes, file.name, (done, total) => {
              setProgressLabel(`Rendering ${file.name} page ${done}/${total}…`);
            });
            const docId = createUid('doc');
            newDocs.push({
              id: docId,
              name: file.name,
              kind: 'pdf',
              formatLabel: 'PDF',
              mimeType: 'application/pdf',
              sizeBytes: bytes.byteLength,
              rawBytes: bytes,
              pageCount: inspected.length,
              addedAt: Date.now(),
            });
            for (const pg of inspected) {
              newPages.push({
                id: createUid('page'),
                docId,
                docName: file.name,
                kind: 'pdf-page',
                formatLabel: 'PDF',
                sourcePageIndex: pg.pageIndex,
                width: pg.width,
                height: pg.height,
                rotation: 0,
                thumbnailUrl: pg.thumbnailUrl,
                selected: true,
              });
            }
          } else {
            const frames = await decodeImageFile(bytes, file.name, file.type);
            const docId = createUid('doc');
            newDocs.push({
              id: docId,
              name: file.name,
              kind: 'image',
              formatLabel: frames[0].formatLabel,
              mimeType: file.type || `image/${frames[0].format}`,
              sizeBytes: bytes.byteLength,
              rawBytes: bytes,
              pageCount: frames.length,
              addedAt: Date.now(),
            });
            frames.forEach((frame, frameIdx) => {
              newPages.push({
                id: createUid('page'),
                docId,
                docName:
                  frames.length > 1
                    ? `${file.name} (Page ${frameIdx + 1})`
                    : file.name,
                kind: 'image',
                formatLabel:
                  frames.length > 1
                    ? `${frame.formatLabel} p.${frameIdx + 1}`
                    : frame.formatLabel,
                sourcePageIndex: frameIdx,
                width: frame.width,
                height: frame.height,
                rotation: 0,
                thumbnailUrl: frame.thumbnailUrl,
                previewUrl: frame.previewUrl,
                normalizedImageBytes: frame.normalizedPngBytes,
                rgba: frame.rgba,
                hasAlpha: frame.hasAlpha,
                exifOrientation: frame.exifOrientation,
                selected: true,
              });
            });
          }
        } catch (err) {
          const hint = file.name.toLowerCase().endsWith('.pdf')
            ? 'pdf'
            : /\.(jpe?g|png|webp|gif|bmp|svg|avif|tiff?|ico)$/i.test(file.name)
              ? 'image'
              : 'unknown';
          const friendly = translateStudioFileError(err, file.name, hint);
          errors.push(friendly.message);
        }
      }

      if (newDocs.length > 0) {
        setDocuments((prev) => [...prev, ...newDocs]);
        setPages((prev) => {
          const merged = [...prev, ...newPages];
          const selectedIdx = merged
            .map((p, idx) => (p.selected ? idx : -1))
            .filter((idx) => idx >= 0);
          setImgExportSettings((s) => ({
            ...s,
            rangeInput: formatIndicesAsRange(selectedIdx),
          }));
          return merged;
        });
        setRenderedImages([]);
        setSplitOutputs({ outputs: [] });

        if (documents.length === 0 && newDocs.length > 0) {
          const stem = sanitizeFilenameStem(newDocs[0].name, 'studio-output');
          setSplitSettings((s) => ({ ...s, outputPrefix: `${stem}-split` }));
          setImgExportSettings((s) => ({ ...s, zipFilename: `${stem}-images` }));
        }

        pushToast(
          'success',
          `Added ${newDocs.length} ${newDocs.length === 1 ? 'file' : 'files'} (${newPages.length} ${newPages.length === 1 ? 'page' : 'pages'})`,
          'Processed locally in your browser.',
        );
      }

      for (const errMsg of errors) {
        pushToast('error', 'Could not import file', errMsg);
      }

      setIsBusy(false);
      setProgressLabel(null);
    },
    [documents.length, pushToast],
  );

  const handleLoadSamples = useCallback(async () => {
    setIsBusy(true);
    setProgressLabel('Generating sample PDF & images…');
    try {
      const sampleMode =
        activeTool === 'images-to-pdf'
          ? 'images-only'
          : activeTool === 'pdf-to-images' || activeTool === 'split'
            ? 'pdf-only'
            : 'all';
      const files = await generateSampleStudioFiles(sampleMode);
      await ingestFiles(files);
    } catch (err) {
      pushToast(
        'error',
        'Sample generation failed',
        err instanceof Error ? err.message : 'Unexpected error',
      );
      setIsBusy(false);
      setProgressLabel(null);
    }
  }, [activeTool, ingestFiles, pushToast]);

  // Clipboard paste support (Ctrl/Cmd + V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        void ingestFiles(items);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ingestFiles]);

  // Global keyboard shortcuts when focus is not inside a text input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (inEditable || lightboxIndex !== null || shortcutsOpen) return;
      if (pages.length === 0) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setPages((prev) => prev.map((p) => ({ ...p, selected: true })));
      } else if (e.key === 'Escape') {
        setPages((prev) => prev.map((p) => ({ ...p, selected: false })));
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedCount > 0) {
          e.preventDefault();
          setPages((prev) => {
            const next = prev.filter((p) => !p.selected);
            revokeUnusedPageBlobUrls(prev, next);
            const remainingDocIds = new Set(next.map((p) => p.docId));
            setDocuments((docs) => docs.filter((d) => remainingDocIds.has(d.id)));
            return next;
          });
        }
      } else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const delta = e.shiftKey ? -90 : 90;
        setPages((prev) => {
          const selectedIds = new Set(prev.filter((p) => p.selected).map((p) => p.id));
          const ids = selectedIds.size > 0 ? selectedIds : new Set(prev.map((p) => p.id));
          return rotatePagesByIds(prev, ids, delta);
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, pages.length, selectedCount, shortcutsOpen]);

  const syncImgRangeFromPages = useCallback((nextPages: StudioPageItem[]) => {
    const selectedIdx = nextPages
      .map((p, idx) => (p.selected ? idx : -1))
      .filter((idx) => idx >= 0);
    setImgExportSettings((s) => ({
      ...s,
      rangeInput: formatIndicesAsRange(selectedIdx),
    }));
  }, []);

  const handleToggleSelect = useCallback(
    (pageId: string) => {
      setPages((prev) => {
        const next = prev.map((p) =>
          p.id === pageId ? { ...p, selected: !p.selected } : p,
        );
        syncImgRangeFromPages(next);
        return next;
      });
    },
    [syncImgRangeFromPages],
  );

  const handleMovePage = useCallback(
    (fromIndex: number, toIndex: number) => {
      setPages((prev) => {
        const movedPage = prev[fromIndex];
        const next = moveArrayItem(prev, fromIndex, toIndex);
        if (movedPage) {
          setLiveAnnouncement(
            `Moved ${movedPage.docName} to position ${toIndex + 1} of ${next.length}.`,
          );
        }
        syncImgRangeFromPages(next);
        return next;
      });
    },
    [syncImgRangeFromPages],
  );

  const handleMoveDocument = useCallback((fromIndex: number, toIndex: number) => {
    setDocuments((prevDocs) => {
      let updatedDocs = prevDocs;
      setPages((prevPages) => {
        const res = reorderDocumentsAndPages(prevDocs, prevPages, fromIndex, toIndex);
        updatedDocs = res.documents;
        return res.pages;
      });
      return updatedDocs;
    });
  }, []);

  const handleRotatePage = useCallback((pageId: string, delta: 90 | -90) => {
    setPages((prev) => rotatePagesByIds(prev, new Set([pageId]), delta));
  }, []);

  const handleRotateBatch = useCallback((delta: 90 | -90) => {
    setPages((prev) => {
      const selectedIds = new Set(prev.filter((p) => p.selected).map((p) => p.id));
      const targetIds =
        selectedIds.size > 0 ? selectedIds : new Set(prev.map((p) => p.id));
      return rotatePagesByIds(prev, targetIds, delta);
    });
  }, []);

  const handleRotateDocument = useCallback((docId: string) => {
    setPages((prev) => {
      const targetIds = new Set(prev.filter((p) => p.docId === docId).map((p) => p.id));
      return rotatePagesByIds(prev, targetIds, 90);
    });
  }, []);

  const handleDuplicatePage = useCallback(
    (pageId: string) => {
      setPages((prev) => {
        const next = duplicatePageById(prev, pageId);
        syncImgRangeFromPages(next);
        return next;
      });
    },
    [syncImgRangeFromPages],
  );

  const handleDeletePage = useCallback(
    (pageId: string) => {
      setPages((prev) => {
        const next = prev.filter((p) => p.id !== pageId);
        revokeUnusedPageBlobUrls(prev, next);
        const remainingDocIds = new Set(next.map((p) => p.docId));
        setDocuments((docs) => docs.filter((d) => remainingDocIds.has(d.id)));
        syncImgRangeFromPages(next);
        return next;
      });
    },
    [syncImgRangeFromPages],
  );

  const handleDeleteDocument = useCallback(
    (docId: string) => {
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      setPages((prev) => {
        const next = prev.filter((p) => p.docId !== docId);
        revokeUnusedPageBlobUrls(prev, next);
        syncImgRangeFromPages(next);
        return next;
      });
    },
    [syncImgRangeFromPages],
  );

  const handleInsertBlank = useCallback(() => {
    setPages((prev) => {
      const lastSelected = prev.reduce(
        (acc, p, idx) => (p.selected ? idx : acc),
        prev.length - 1,
      );
      const next = insertBlankPage(prev, lastSelected);
      syncImgRangeFromPages(next);
      return next;
    });
    pushToast('info', 'Inserted blank A4 page');
  }, [pushToast, syncImgRangeFromPages]);

  const handleSort = useCallback(
    (direction: 'asc' | 'desc' | 'reverse') => {
      const effectiveView = activeTool === 'organize' ? viewMode : 'pages';
      const sorted = sortWorkspaceItems(documents, pages, direction, effectiveView);
      setDocuments(sorted.documents);
      setPages(sorted.pages);
      syncImgRangeFromPages(sorted.pages);
    },
    [activeTool, documents, pages, syncImgRangeFromPages, viewMode],
  );

  const handleDeleteSelected = useCallback(() => {
    setPages((prev) => {
      const next = prev.filter((p) => !p.selected);
      revokeUnusedPageBlobUrls(prev, next);
      const remainingDocIds = new Set(next.map((p) => p.docId));
      setDocuments((docs) => docs.filter((d) => remainingDocIds.has(d.id)));
      syncImgRangeFromPages(next);
      return next;
    });
  }, [syncImgRangeFromPages]);

  const handleClearAll = useCallback(() => {
    setPages((prev) => {
      revokeUnusedPageBlobUrls(prev, []);
      return [];
    });
    setDocuments([]);
    setRenderedImages([]);
    setSplitOutputs({ outputs: [] });
    setLightboxIndex(null);
  }, []);

  const handleApplyImgRangeSelection = useCallback((rangeText: string) => {
    setPages((prev) => {
      if (!rangeText.trim()) {
        return prev;
      }
      const parsed = parseSelectionRange(rangeText, prev.length);
      if (parsed.error) return prev;
      const idxSet = new Set(parsed.indices);
      return prev.map((p, idx) => ({ ...p, selected: idxSet.has(idx) }));
    });
  }, []);

  // =========================================================================
  // EXPORT WORKFLOWS
  // =========================================================================
  const handleExportPdf = useCallback(async () => {
    const targetPages =
      activeTool === 'images-to-pdf' && imagesOnlyInImgMode && imagePageCount > 0
        ? pages.filter((p) => p.kind === 'image' || p.kind === 'blank')
        : pages;

    if (targetPages.length === 0) {
      pushToast('error', 'Nothing to export', 'Add at least one image or PDF page first.');
      return;
    }

    setIsBusy(true);
    setProgressLabel('Assembling PDF…');
    try {
      const pdfBytes = await buildPdfFromPages({
        pages: targetPages,
        documentsById,
        settings: pdfSettings,
        onProgress: (done, total) => {
          setProgressLabel(`Embedding page ${done}/${total}…`);
        },
      });
      const stem = sanitizeFilenameStem(pdfSettings.outputFilename, 'studio-output');
      const filename = `${stem}.pdf`;
      triggerBrowserDownload(pdfBytes, filename, 'application/pdf');
      pushToast(
        'success',
        `Downloaded ${filename}`,
        `${targetPages.length} ${targetPages.length === 1 ? 'page' : 'pages'} exported locally.`,
      );
    } catch (err) {
      pushToast(
        'error',
        'PDF export failed',
        err instanceof Error ? err.message : 'Unable to build PDF.',
      );
    } finally {
      setIsBusy(false);
      setProgressLabel(null);
    }
  }, [
    activeTool,
    documentsById,
    imagePageCount,
    imagesOnlyInImgMode,
    pages,
    pdfSettings,
    pushToast,
  ]);

  const handleRenderImages = useCallback(
    async (alsoDownloadZip: boolean) => {
      const selectedPages = pages.filter((p) => p.selected);
      if (selectedPages.length === 0) {
        pushToast('error', 'No pages selected', 'Select at least one page to render.');
        return;
      }

      setIsBusy(true);
      setProgressLabel('Rendering pages…');
      try {
        const outputs = await exportPagesToImages({
          pages: selectedPages,
          documentsById,
          format: imgExportSettings.format,
          dpi: imgExportSettings.dpi,
          quality: imgExportSettings.quality,
          onProgress: (done, total) => {
            setProgressLabel(`Rasterizing page ${done}/${total} at ${imgExportSettings.dpi} DPI…`);
          },
        });
        setRenderedImages(outputs);

        if (alsoDownloadZip) {
          setProgressLabel('Packaging ZIP archive…');
          const zipBytes = await bundleFilesAsZip(
            outputs.map((o) => ({ filename: o.filename, bytes: o.bytes })),
          );
          const zipStem = sanitizeFilenameStem(imgExportSettings.zipFilename, 'pdf-images');
          const zipName = `${zipStem}.zip`;
          triggerBrowserDownload(zipBytes, zipName, 'application/zip');
          pushToast(
            'success',
            `Downloaded ${zipName}`,
            `Contains ${outputs.length} ${imgExportSettings.format.toUpperCase()} image(s) at ${imgExportSettings.dpi} DPI.`,
          );
        } else {
          pushToast(
            'success',
            `Rendered ${outputs.length} ${outputs.length === 1 ? 'image' : 'images'}`,
            'Ready for individual or ZIP download below.',
          );
        }
      } catch (err) {
        pushToast(
          'error',
          'Image export failed',
          err instanceof Error ? err.message : 'Unable to rasterize PDF pages.',
        );
      } finally {
        setIsBusy(false);
        setProgressLabel(null);
      }
    },
    [documentsById, imgExportSettings, pages, pushToast],
  );

  const handleDownloadGalleryZip = useCallback(async () => {
    if (renderedImages.length === 0) return;
    const zipBytes = await bundleFilesAsZip(
      renderedImages.map((o) => ({ filename: o.filename, bytes: o.bytes })),
    );
    const zipStem = sanitizeFilenameStem(imgExportSettings.zipFilename, 'pdf-images');
    triggerBrowserDownload(zipBytes, `${zipStem}.zip`, 'application/zip');
  }, [imgExportSettings.zipFilename, renderedImages]);

  const handleExportSplit = useCallback(async () => {
    if (pages.length === 0) return;
    setIsBusy(true);
    setProgressLabel('Splitting PDF pages…');
    try {
      const res = await splitWorkspacePages({
        pages,
        documentsById,
        splitSettings,
        defaultPdfSettings: pdfSettings,
        onProgress: (done, total) => {
          setProgressLabel(`Building split file ${done}/${total}…`);
        },
      });
      setSplitOutputs(res);

      if (res.outputs.length === 1) {
        const single = res.outputs[0];
        triggerBrowserDownload(single.bytes, single.filename, 'application/pdf');
        pushToast(
          'success',
          `Extracted ${single.filename}`,
          `${single.pageCount} page(s) saved.`,
        );
      } else if (res.zipBytes) {
        const prefix = sanitizeFilenameStem(splitSettings.outputPrefix, 'split');
        const zipName = `${prefix}_bundle.zip`;
        triggerBrowserDownload(res.zipBytes, zipName, 'application/zip');
        pushToast(
          'success',
          `Downloaded ${zipName}`,
          `Split into ${res.outputs.length} PDF files.`,
        );
      }
    } catch (err) {
      pushToast(
        'error',
        'Split failed',
        err instanceof Error ? err.message : 'Invalid split configuration.',
      );
    } finally {
      setIsBusy(false);
      setProgressLabel(null);
    }
  }, [documentsById, pages, pdfSettings, pushToast, splitSettings]);

  const isExternalFileDrag = (e: React.DragEvent): boolean => {
    const types = Array.from(e.dataTransfer.types);
    return types.includes('Files') && !types.includes(INTERNAL_CARD_DRAG_MIME);
  };

  const effectiveViewMode = activeTool === 'organize' ? viewMode : 'pages';

  return (
    <div
      onDragOver={(e) => {
        if (isExternalFileDrag(e)) {
          e.preventDefault();
          if (!isDraggingFiles) setIsDraggingFiles(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setIsDraggingFiles(false);
      }}
      onDrop={(e) => {
        if (isExternalFileDrag(e)) {
          e.preventDefault();
          setIsDraggingFiles(false);
          if (e.dataTransfer.files.length > 0) {
            void ingestFiles(e.dataTransfer.files);
          }
        }
      }}
      className="flex min-h-screen flex-col"
    >
      {/* Hidden Accessible Multi-Format File Input */}
      <input
        ref={fileInputRef}
        data-testid="file-input"
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void ingestFiles(e.target.files);
            e.target.value = '';
          }
        }}
        className="sr-only"
      />

      {/* Screen-Reader Polite Live Region for Reorder Announcements */}
      <div role="status" aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Full-Window External File Drop Overlay when Workspace already has files */}
      {isDraggingFiles && pages.length > 0 ? (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-indigo-950/55 p-6 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-indigo-300 bg-slate-900/95 px-12 py-10 text-white shadow-2xl">
            <FileUp className="h-12 w-12 text-indigo-400" />
            <p className="text-lg font-bold">Drop PDFs or Images to Add to Workspace</p>
            <p className="text-xs text-slate-300">100% local processing — zero server uploads</p>
          </div>
        </div>
      ) : null}

      <Header
        activeTool={activeTool}
        onSelectTool={(nextTool) => {
          setActiveTool(nextTool);
          if (nextTool === 'images-to-pdf' && pdfSettings.outputFilename === 'studio-merged') {
            setPdfSettings((s) => ({ ...s, outputFilename: 'images-converted' }));
          }
        }}
        isDark={isDark}
        onToggleTheme={handleToggleTheme}
        onOpenFilePicker={() => fileInputRef.current?.click()}
        onLoadSamples={() => void handleLoadSamples()}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        isBusy={isBusy}
        pageCount={pages.length}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6">
        {pages.length === 0 ? (
          <DropZoneHero
            activeTool={activeTool}
            isDraggingFiles={isDraggingFiles}
            isBusy={isBusy}
            onOpenFilePicker={() => fileInputRef.current?.click()}
            onLoadSamples={() => void handleLoadSamples()}
          />
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
            {/* Left / Center Interactive Canvas */}
            <div className="min-w-0 flex-1 space-y-4">
              <WorkspaceToolbar
                activeTool={activeTool}
                viewMode={effectiveViewMode}
                onChangeViewMode={setViewMode}
                docCount={documents.length}
                pageCount={pages.length}
                selectedCount={selectedCount}
                hasInterleavedNotice={interleaved}
                onSelectAll={() => {
                  setPages((prev) => {
                    const next = prev.map((p) => ({ ...p, selected: true }));
                    syncImgRangeFromPages(next);
                    return next;
                  });
                }}
                onSelectNone={() => {
                  setPages((prev) => {
                    const next = prev.map((p) => ({ ...p, selected: false }));
                    syncImgRangeFromPages(next);
                    return next;
                  });
                }}
                onRotateBatch={handleRotateBatch}
                onInsertBlank={handleInsertBlank}
                onSort={handleSort}
                onDeleteSelected={handleDeleteSelected}
                onClearAll={handleClearAll}
              />

              {effectiveViewMode === 'documents' ? (
                <DocumentGrid
                  documents={documents}
                  pages={pages}
                  onMoveDocument={handleMoveDocument}
                  onRotateDocument={handleRotateDocument}
                  onDeleteDocument={handleDeleteDocument}
                />
              ) : (
                <PageGrid
                  pages={pages}
                  onToggleSelect={handleToggleSelect}
                  onMovePage={handleMovePage}
                  onRotatePage={handleRotatePage}
                  onDuplicatePage={handleDuplicatePage}
                  onDeletePage={handleDeletePage}
                  onInspectPage={(idx) => setLightboxIndex(idx)}
                />
              )}

              {activeTool === 'pdf-to-images' ? (
                <RenderedImagesGallery
                  images={renderedImages}
                  onDownloadAllZip={() => void handleDownloadGalleryZip()}
                  onClearGallery={() => setRenderedImages([])}
                />
              ) : null}

              {activeTool === 'split' ? (
                <SplitOutputsPanel
                  outputs={splitOutputs.outputs}
                  onDownloadZip={
                    splitOutputs.zipBytes
                      ? () => {
                          const prefix = sanitizeFilenameStem(
                            splitSettings.outputPrefix,
                            'split',
                          );
                          triggerBrowserDownload(
                            splitOutputs.zipBytes!,
                            `${prefix}_bundle.zip`,
                            'application/zip',
                          );
                        }
                      : undefined
                  }
                  onClear={() => setSplitOutputs({ outputs: [] })}
                />
              ) : null}
            </div>

            {/* Right Configuration & Export Sidebar */}
            <SettingsSidebar
              activeTool={activeTool}
              totalPages={pages.length}
              imagePageCount={imagePageCount}
              selectedCount={selectedCount}
              imagesOnlyInImgMode={imagesOnlyInImgMode}
              onToggleImagesOnlyInImgMode={setImagesOnlyInImgMode}
              pdfSettings={pdfSettings}
              onUpdatePdfSettings={(patch) =>
                setPdfSettings((prev) => ({ ...prev, ...patch }))
              }
              imgExportSettings={imgExportSettings}
              onUpdateImgExportSettings={(patch) =>
                setImgExportSettings((prev) => ({ ...prev, ...patch }))
              }
              onApplyImgRangeSelection={handleApplyImgRangeSelection}
              splitSettings={splitSettings}
              onUpdateSplitSettings={(patch) =>
                setSplitSettings((prev) => ({ ...prev, ...patch }))
              }
              isBusy={isBusy}
              progressLabel={progressLabel}
              onExportPdf={() => void handleExportPdf()}
              onRenderImagesPreview={() => void handleRenderImages(false)}
              onExportImagesZip={() => void handleRenderImages(true)}
              onExportSplit={() => void handleExportSplit()}
            />
          </div>
        )}
      </main>

      <LightboxModal
        pageIndex={lightboxIndex}
        pages={pages}
        documentsById={documentsById}
        onClose={() => setLightboxIndex(null)}
        onNavigate={(nextIdx) => setLightboxIndex(nextIdx)}
        onRotatePage={handleRotatePage}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
