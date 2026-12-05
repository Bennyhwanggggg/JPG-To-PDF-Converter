import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bold,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Eraser,
  Highlighter,
  ImagePlus,
  Italic,
  Minus,
  MousePointer,
  Move,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  Scissors,
  Shapes,
  Square,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react';
import {
  type InkPoint,
  type PdfAnnotation,
  type PdfFontFamily,
} from '../../lib/pdfEditAndSign';
import {
  extractEditablePageElementsFromPage,
  liftPageRegionToEditableImage,
  type ExtractedPdfImageItem,
  type ExtractedPdfTextItem,
} from '../../lib/pdfPageInspector';
import {
  isImeComposingKeyEvent,
  useCanvasKeyboardShortcuts,
  useUndoRedoHistory,
} from './canvasHistory';
import {
  cancelCanvasPdfRender,
  clampDimensionsForWebKit,
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export type EditToolMode =
  | 'select'
  | 'text'
  | 'image'
  | 'lift'
  | 'pen'
  | 'highlight'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'whiteout';

export interface AddedTextItem {
  id: string;
  kind: 'added-text';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSizePt: number;
  fontFamily: PdfFontFamily;
  bold: boolean;
  fontWeight?: 400 | 600 | 700;
  italic: boolean;
  lineHeight: number;
  ascentRatio?: number;
  textColor: string;
  backgroundColor?: string;
}

export interface AddedImageItem {
  id: string;
  kind: 'added-image';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  imageDataUrl: string;
}

export interface AddedShapeItem {
  id: string;
  kind: 'added-shape';
  shapeType: 'rect' | 'ellipse' | 'line' | 'whiteout';
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number;
}

export interface AddedInkItem {
  id: string;
  kind: 'added-ink';
  pageIndex: number;
  points: InkPoint[];
  strokeColor: string;
  thickness: number;
  isHighlighter: boolean;
}

export type AddedEditorItem =
  | AddedTextItem
  | AddedImageItem
  | AddedShapeItem
  | AddedInkItem;

export interface SinglePageEditState {
  inspected: boolean;
  existingTexts: ExtractedPdfTextItem[];
  existingImages: ExtractedPdfImageItem[];
  addedItems: AddedEditorItem[];
}

export type DocumentEditState = Record<number, SinglePageEditState>;

/**
 * High-fidelity CSS font stacks calibrated to match PDF StandardFonts character metrics:
 * - `sans` uses `Helvetica, 'Helvetica Neue', Arial, Calibri, sans-serif` (matches StandardFonts.Helvetica widths closely)
 * - `serif` uses `'Times New Roman', Times, Georgia, Cambria, serif` (matches StandardFonts.TimesRoman)
 * - `mono` uses `'Courier New', Courier, monospace` (matches StandardFonts.Courier)
 */
export function getPdfFontFamilyCss(family: PdfFontFamily): string {
  if (family === 'serif') {
    return "'Times New Roman', Times, Georgia, Cambria, serif";
  }
  if (family === 'mono') {
    return "'Courier New', Courier, monospace";
  }
  return "Helvetica, 'Helvetica Neue', Arial, Calibri, sans-serif";
}

export function isExistingTextModified(item: ExtractedPdfTextItem): boolean {
  if (item.deleted) return true;
  if (item.text !== item.originalText) return true;
  if (Math.abs(item.x - item.origX) > 0.004) return true;
  if (Math.abs(item.y - item.origY) > 0.004) return true;
  return Boolean(item.styleModified);
}

export function isExistingImageModified(item: ExtractedPdfImageItem): boolean {
  if (item.deleted || item.isLiftedRegion) return true;
  if (Math.abs(item.x - item.origX) > 0.003) return true;
  if (Math.abs(item.y - item.origY) > 0.003) return true;
  if (Math.abs(item.width - item.origW) > 0.003) return true;
  if (Math.abs(item.height - item.origH) > 0.003) return true;
  return Boolean(item.replaced);
}

/**
 * Builds the flat PDF export annotation array in strict 3-pass Z-order:
 *   Pass 1 ('source-mask'): Background masks erasing moved/edited/deleted original PDF text & images
 *   Pass 2 ('source-replacement'): Replacement text & images for modified/moved existing PDF items
 *   Pass 3 ('user'): User-added annotations in exact creation order
 */
export function buildAnnotationsForExport(
  docState: DocumentEditState
): PdfAnnotation[] {
  const pass1Masks: PdfAnnotation[] = [];
  const pass2Replacements: PdfAnnotation[] = [];
  const pass3UserAdded: PdfAnnotation[] = [];

  const pageIndices = Object.keys(docState)
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  for (const pageIndex of pageIndices) {
    const pageState = docState[pageIndex];
    if (!pageState) continue;

    for (const txt of pageState.existingTexts) {
      if (!isExistingTextModified(txt)) continue;

      pass1Masks.push({
        id: `mask-${txt.id}`,
        kind: 'mask',
        type: 'mask',
        layer: 'source-mask',
        pageIndex,
        x: txt.origX,
        y: txt.origY,
        width: txt.origW,
        height: txt.origH,
        fillColor: txt.backgroundMaskColor || '#ffffff',
      });

      if (!txt.deleted && txt.text.trim().length > 0) {
        const movedFromOrigin =
          Math.abs(txt.x - txt.origX) > 0.006 ||
          Math.abs(txt.y - txt.origY) > 0.006;
        const expandedBeyondMask =
          txt.width < txt.origW - 0.01 ||
          txt.text.split('\n').length > txt.originalText.split('\n').length ||
          txt.text.length > txt.originalText.length + 10;
        const needsPaperFill =
          !txt.transparentBg && (movedFromOrigin || expandedBeyondMask);

        pass2Replacements.push({
          id: `repl-${txt.id}`,
          kind: 'text',
          type: 'text',
          layer: 'source-replacement',
          pageIndex,
          x: txt.x,
          y: txt.y,
          width: txt.width,
          height: txt.height,
          text: txt.text,
          fontSize: txt.fontSizePt,
          fontFamily: txt.fontFamily,
          bold: txt.bold,
          fontWeight: txt.fontWeight,
          italic: txt.italic,
          lineHeight: txt.lineHeight,
          ascentRatio: txt.ascentRatio,
          color: txt.textColor,
          backgroundColor: needsPaperFill
            ? txt.backgroundMaskColor || '#ffffff'
            : undefined,
          padding: 0,
        });
      }
    }

    for (const img of pageState.existingImages) {
      if (!isExistingImageModified(img)) continue;

      pass1Masks.push({
        id: `mask-${img.id}`,
        kind: 'mask',
        type: 'mask',
        layer: 'source-mask',
        pageIndex,
        x: img.origX,
        y: img.origY,
        width: img.origW,
        height: img.origH,
        fillColor: img.maskColor || '#ffffff',
      });

      if (!img.deleted && img.imageDataUrl) {
        pass2Replacements.push({
          id: `repl-${img.id}`,
          kind: 'image',
          type: 'image',
          layer: 'source-replacement',
          pageIndex,
          x: img.x,
          y: img.y,
          width: img.width,
          height: img.height,
          dataUrl: img.imageDataUrl,
        });
      }
    }

    for (const item of pageState.addedItems) {
      if (item.kind === 'added-text') {
        if (!item.text.trim()) continue;
        pass3UserAdded.push({
          id: item.id,
          kind: 'text',
          type: 'text',
          layer: 'user',
          pageIndex,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          text: item.text,
          fontSize: item.fontSizePt,
          fontFamily: item.fontFamily,
          bold: item.bold,
          fontWeight: item.fontWeight ?? (item.bold ? 700 : 400),
          italic: item.italic,
          lineHeight: item.lineHeight ?? 1.24,
          ascentRatio: item.ascentRatio ?? 0.88,
          color: item.textColor,
          backgroundColor: item.backgroundColor,
        });
      } else if (item.kind === 'added-image') {
        pass3UserAdded.push({
          id: item.id,
          kind: 'image',
          type: 'image',
          layer: 'user',
          pageIndex,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          dataUrl: item.imageDataUrl,
        });
      } else if (item.kind === 'added-ink') {
        if (item.points.length === 0) continue;
        pass3UserAdded.push({
          id: item.id,
          kind: 'ink',
          type: 'ink',
          layer: 'user',
          pageIndex,
          points: item.points,
          strokeColor: item.strokeColor,
          thickness: item.thickness,
          isHighlighter: item.isHighlighter,
          opacity: item.isHighlighter ? 0.36 : 1,
        });
      } else if (item.kind === 'added-shape') {
        if (item.shapeType === 'whiteout') {
          pass3UserAdded.push({
            id: item.id,
            kind: 'whiteout',
            type: 'whiteout',
            layer: 'user',
            pageIndex,
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            fillColor: item.fillColor ?? '#ffffff',
          });
        } else if (item.shapeType === 'rect') {
          pass3UserAdded.push({
            id: item.id,
            kind: 'rect',
            type: 'rect',
            layer: 'user',
            pageIndex,
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            strokeColor: item.strokeColor,
            fillColor: item.fillColor,
            strokeWidth: item.strokeWidth,
          });
        } else if (item.shapeType === 'ellipse') {
          pass3UserAdded.push({
            id: item.id,
            kind: 'ellipse',
            type: 'ellipse',
            layer: 'user',
            pageIndex,
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            strokeColor: item.strokeColor,
            fillColor: item.fillColor,
            strokeWidth: item.strokeWidth,
          });
        } else if (item.shapeType === 'line') {
          pass3UserAdded.push({
            id: item.id,
            kind: 'line',
            type: 'line',
            layer: 'user',
            pageIndex,
            x1: item.x1 ?? item.x,
            y1: item.y1 ?? item.y,
            x2: item.x2 ?? item.x + item.width,
            y2: item.y2 ?? item.y + item.height,
            strokeColor: item.strokeColor,
            strokeWidth: item.strokeWidth,
          });
        }
      }
    }
  }

  return [...pass1Masks, ...pass2Replacements, ...pass3UserAdded];
}

const COLOR_SWATCHES = [
  { hex: '#000000', label: 'Black' },
  { hex: '#1e3a8a', label: 'Navy' },
  { hex: '#1d4ed8', label: 'Blue' },
  { hex: '#dc2626', label: 'Red' },
  { hex: '#0f766e', label: 'Teal' },
] as const;

const SHAPE_MODES = new Set<EditToolMode>(['rect', 'ellipse', 'line', 'lift']);

let editItemCounter = 0;
function nextEditId(prefix: string): string {
  editItemCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${editItemCounter}`;
}

function clamp(v: number, min: number, max: number): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin;
  if (!Number.isFinite(v)) return safeMin;
  return Math.max(safeMin, Math.min(safeMax, v));
}

function formatPtLabel(pt: number): string {
  const safePt = Number.isFinite(pt) ? clamp(pt, 6, 72) : 12;
  const rounded = Math.round(safePt * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}pt` : `${rounded.toFixed(1)}pt`;
}

function emptyPageState(): SinglePageEditState {
  return {
    inspected: false,
    existingTexts: [],
    existingImages: [],
    addedItems: [],
  };
}

export interface EditPdfStudioProps {
  pdfBytes: Uint8Array;
  onAnnotationsChange: (annotations: PdfAnnotation[]) => void;
}

export const EditPdfStudio: React.FC<EditPdfStudioProps> = ({
  pdfBytes,
  onAnnotationsChange,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [pageSizePt, setPageSizePt] = useState<{ width: number; height: number }>({
    width: 595.28,
    height: 841.89,
  });
  const [stageCssSize, setStageCssSize] = useState<{ width: number; height: number }>({
    width: 760,
    height: 1075,
  });

  const [toolMode, setToolMode] = useState<EditToolMode>('select');
  const [lastShapeMode, setLastShapeMode] = useState<'rect' | 'ellipse' | 'line' | 'lift'>('rect');
  const [shapesMenuOpen, setShapesMenuOpen] = useState<boolean>(false);
  const [activeColor, setActiveColor] = useState<string>('#000000');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [fontSizeDraft, setFontSizeDraft] = useState<string | null>(null);

  const [draftBox, setDraftBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [draftInk, setDraftInk] = useState<InkPoint[] | null>(null);

  const {
    present: docState,
    presentRef: docStateRef,
    canUndo,
    canRedo,
    setPresentLive,
    commit,
    commitFromSnapshot,
    undo,
    redo,
    reset,
  } = useUndoRedoHistory<DocumentEditState>({});

  const pageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageStageRef = useRef<HTMLDivElement | null>(null);
  const addImageInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const inlineInputRef = useRef<HTMLTextAreaElement | null>(null);
  const shapesMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onAnnotationsChange(buildAnnotationsForExport(docState));
  }, [docState, onAnnotationsChange]);

  // Close Shapes popover on outside click
  useEffect(() => {
    if (!shapesMenuOpen || typeof document === 'undefined') return;
    const onDown = (ev: PointerEvent) => {
      if (shapesMenuRef.current && !shapesMenuRef.current.contains(ev.target as Node)) {
        setShapesMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [shapesMenuOpen]);

  useEffect(() => {
    const el = pageStageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.contentRect.width > 0) {
        setStageCssSize({
          width: entry.contentRect.width,
          height: Math.max(1, entry.contentRect.height),
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let openedDoc: PDFDocumentProxy | null = null;

    reset({});
    setCurrentPage(0);
    setSelectedId(null);
    setEditingTextId(null);

    openPdfJsDocument(pdfBytes)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy().catch(() => {});
          return;
        }
        openedDoc = doc;
        setPdfDoc(doc);
        setPageCount(doc.numPages);
      })
      .catch(() => {
        if (!cancelled) {
          setPdfDoc(null);
          setPageCount(1);
        }
      });

    return () => {
      cancelled = true;
      if (openedDoc) {
        void openedDoc.destroy().catch(() => {});
      }
    };
  }, [pdfBytes, reset]);

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const canvas = pageCanvasRef.current;
    if (!pdfDoc || !canvas) return;

    const desiredW = Math.max(680, Math.round(pageStageRef.current?.clientWidth || 820));

    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW, abortController.signal)
      .then(async (metrics) => {
        if (cancelled) return;
        setPageSizePt({
          width: metrics.pageWidthPt,
          height: metrics.pageHeightPt,
        });
        if (pageStageRef.current) {
          const r = pageStageRef.current.getBoundingClientRect();
          if (r.width > 0) {
            setStageCssSize({ width: r.width, height: Math.max(1, r.height) });
          }
        }

        if (docStateRef.current[currentPage]?.inspected) {
          return;
        }

        const extracted = await extractEditablePageElementsFromPage(
          metrics.page,
          currentPage,
          { renderedCanvas: canvas }
        );
        if (cancelled) return;

        setPresentLive((prev) => {
          if (prev[currentPage]?.inspected) return prev;
          return {
            ...prev,
            [currentPage]: {
              inspected: true,
              existingTexts: extracted.textItems,
              existingImages: extracted.imageItems,
              addedItems: prev[currentPage]?.addedItems ?? [],
            },
          };
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      abortController.abort();
      cancelCanvasPdfRender(canvas);
    };
  }, [pdfDoc, currentPage, docStateRef, setPresentLive]);

  const syncInlineTextareaHeight = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(18, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    if (editingTextId && inlineInputRef.current) {
      const el = inlineInputRef.current;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
      syncInlineTextareaHeight(el);
    }
  }, [editingTextId, syncInlineTextareaHeight]);

  const currentPageState: SinglePageEditState =
    docState[currentPage] ?? emptyPageState();

  const updateCurrentPageCommit = useCallback(
    (updater: (page: SinglePageEditState) => SinglePageEditState) => {
      commit((prev) => {
        const curr = prev[currentPage] ?? emptyPageState();
        return {
          ...prev,
          [currentPage]: updater(curr),
        };
      });
    },
    [commit, currentPage]
  );

  const updateCurrentPageLive = useCallback(
    (updater: (page: SinglePageEditState) => SinglePageEditState) => {
      setPresentLive((prev) => {
        const curr = prev[currentPage] ?? emptyPageState();
        return {
          ...prev,
          [currentPage]: updater(curr),
        };
      });
    },
    [setPresentLive, currentPage]
  );

  const pruneEmptyAddedTexts = useCallback(
    (closingId: string | null) => {
      if (!closingId) return;
      const added = currentPageState.addedItems.find(
        (a) => a.id === closingId && a.kind === 'added-text'
      ) as AddedTextItem | undefined;
      if (added && !added.text.trim()) {
        updateCurrentPageLive((page) => ({
          ...page,
          addedItems: page.addedItems.filter((a) => a.id !== closingId),
        }));
        if (selectedId === closingId) {
          setSelectedId(null);
        }
      }
    },
    [currentPageState.addedItems, selectedId, updateCurrentPageLive]
  );

  const closeInlineEditor = useCallback(() => {
    if (editingTextId) {
      pruneEmptyAddedTexts(editingTextId);
      setEditingTextId(null);
    }
  }, [editingTextId, pruneEmptyAddedTexts]);

  const deleteItemById = useCallback(
    (targetId: string | null) => {
      if (!targetId) return;
      updateCurrentPageCommit((page) => ({
        ...page,
        existingTexts: page.existingTexts.map((t) =>
          t.id === targetId ? { ...t, deleted: true } : t
        ),
        existingImages: page.existingImages.map((img) =>
          img.id === targetId ? { ...img, deleted: true } : img
        ),
        addedItems: page.addedItems.filter((a) => a.id !== targetId),
      }));
      if (selectedId === targetId) setSelectedId(null);
      if (editingTextId === targetId) setEditingTextId(null);
    },
    [updateCurrentPageCommit, selectedId, editingTextId]
  );

  useCanvasKeyboardShortcuts({
    onUndo: () => {
      setEditingTextId(null);
      undo();
    },
    onRedo: () => {
      setEditingTextId(null);
      redo();
    },
    onDeleteSelected: () => {
      if (!editingTextId && selectedId) {
        deleteItemById(selectedId);
      }
    },
    onEscape: () => {
      closeInlineEditor();
      setSelectedId(null);
      setShapesMenuOpen(false);
      setToolMode('select');
    },
  });

  const stageNormCoords = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } => {
    const stage = pageStageRef.current;
    if (!stage) return { x: 0.5, y: 0.5 };
    const rect = stage.getBoundingClientRect();
    return {
      x: clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1),
      y: clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1),
    };
  };

  const stageDrawRef = useRef<{
    pointerId: number;
    mode: EditToolMode;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    points: InkPoint[];
  } | null>(null);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-contextual-bar]')) return;

    if (toolMode === 'select') {
      if (!target.closest('[data-editable-item]')) {
        closeInlineEditor();
        setSelectedId(null);
      }
      return;
    }

    if (
      toolMode === 'text' ||
      toolMode === 'lift' ||
      toolMode === 'pen' ||
      toolMode === 'highlight' ||
      toolMode === 'rect' ||
      toolMode === 'ellipse' ||
      toolMode === 'line' ||
      toolMode === 'whiteout'
    ) {
      e.preventDefault();
      closeInlineEditor();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const pt = stageNormCoords(e.clientX, e.clientY);
      stageDrawRef.current = {
        pointerId: e.pointerId,
        mode: toolMode,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: pt.x,
        startY: pt.y,
        points: [pt],
      };
      if (toolMode === 'pen' || toolMode === 'highlight') {
        setDraftInk([pt]);
      } else if (toolMode !== 'text') {
        setDraftBox({
          x: pt.x,
          y: pt.y,
          width: 0,
          height: 0,
          x1: pt.x,
          y1: pt.y,
          x2: pt.x,
          y2: pt.y,
        });
      }
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const draw = stageDrawRef.current;
    if (!draw || draw.pointerId !== e.pointerId) return;
    e.preventDefault();
    const pt = stageNormCoords(e.clientX, e.clientY);

    if (draw.mode === 'pen' || draw.mode === 'highlight') {
      const prev = draw.points[draw.points.length - 1];
      if (Math.hypot(pt.x - prev.x, pt.y - prev.y) >= 0.002) {
        draw.points.push(pt);
        setDraftInk([...draw.points]);
      }
      return;
    }

    const dragPx = Math.hypot(
      e.clientX - draw.startClientX,
      e.clientY - draw.startClientY
    );
    if (draw.mode === 'text' && dragPx < 8) {
      return;
    }

    const minX = Math.min(draw.startX, pt.x);
    const minY = Math.min(draw.startY, pt.y);
    const w = Math.abs(pt.x - draw.startX);
    const h = Math.abs(pt.y - draw.startY);
    setDraftBox({
      x: minX,
      y: minY,
      width: w,
      height: h,
      x1: draw.startX,
      y1: draw.startY,
      x2: pt.x,
      y2: pt.y,
    });
  };

  const finishStagePointerDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    const draw = stageDrawRef.current;
    if (!draw || draw.pointerId !== e.pointerId) return;
    stageDrawRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    const pt = stageNormCoords(e.clientX, e.clientY);
    const dragPx = Math.hypot(
      e.clientX - draw.startClientX,
      e.clientY - draw.startClientY
    );

    if (draw.mode === 'text') {
      setDraftBox(null);
      const isMarquee = dragPx >= 12;
      const defaultWidth = 0.38;
      const rawMinX = Math.min(draw.startX, pt.x);
      const rawMinY = Math.min(draw.startY, pt.y);
      const width = isMarquee
        ? clamp(Math.abs(pt.x - draw.startX), 0.18, 0.94)
        : defaultWidth;
      const x = isMarquee
        ? clamp(rawMinX, 0.02, Math.max(0.02, 1 - width - 0.02))
        : clamp(draw.startX, 0.03, 1 - defaultWidth - 0.03);
      const y = isMarquee
        ? clamp(rawMinY, 0.02, 0.94)
        : clamp(draw.startY - 0.012, 0.02, 0.94);
      const height = isMarquee
        ? Math.max(0.035, Math.abs(pt.y - draw.startY))
        : 0.04;

      const newId = nextEditId('added-text');
      const newText: AddedTextItem = {
        id: newId,
        kind: 'added-text',
        pageIndex: currentPage,
        x,
        y,
        width,
        height,
        text: '',
        fontSizePt: 12,
        fontFamily: 'sans',
        bold: false,
        fontWeight: 400,
        italic: false,
        lineHeight: 1.24,
        ascentRatio: 0.88,
        textColor: activeColor === '#ffffff' ? '#000000' : activeColor,
      };
      updateCurrentPageCommit((p) => ({
        ...p,
        addedItems: [...p.addedItems, newText],
      }));
      setSelectedId(newId);
      setEditingTextId(newId);
      setToolMode('select');
      return;
    }

    if (draw.mode === 'pen' || draw.mode === 'highlight') {
      const pts = draw.points.length > 0 ? [...draw.points] : [pt];
      setDraftInk(null);
      const id = nextEditId('ink');
      const isHighlighter = draw.mode === 'highlight';
      const inkItem: AddedInkItem = {
        id,
        kind: 'added-ink',
        pageIndex: currentPage,
        points: pts,
        strokeColor: isHighlighter
          ? '#facc15'
          : activeColor === '#ffffff'
            ? '#000000'
            : activeColor,
        thickness: isHighlighter ? 14 : 2.6,
        isHighlighter,
      };
      updateCurrentPageCommit((p) => ({
        ...p,
        addedItems: [...p.addedItems, inkItem],
      }));
      setSelectedId(id);
      return;
    }

    const minX = Math.min(draw.startX, pt.x);
    const minY = Math.min(draw.startY, pt.y);
    const w = Math.abs(pt.x - draw.startX);
    const h = Math.abs(pt.y - draw.startY);
    setDraftBox(null);

    if (draw.mode === 'lift') {
      if (w < 0.015 || h < 0.015) return;
      const lifted = liftPageRegionToEditableImage(
        currentPage,
        { x: minX, y: minY, width: w, height: h },
        { canvas: pageCanvasRef.current },
        nextEditId('patch')
      );
      updateCurrentPageCommit((p) => ({
        ...p,
        existingImages: [...p.existingImages, lifted],
      }));
      setSelectedId(lifted.id);
      setToolMode('select');
      return;
    }

    if (draw.mode === 'line') {
      if (Math.hypot(pt.x - draw.startX, pt.y - draw.startY) < 0.01) return;
      const id = nextEditId('line');
      const shape: AddedShapeItem = {
        id,
        kind: 'added-shape',
        shapeType: 'line',
        pageIndex: currentPage,
        x: minX,
        y: minY,
        width: Math.max(0.01, w),
        height: Math.max(0.01, h),
        x1: draw.startX,
        y1: draw.startY,
        x2: pt.x,
        y2: pt.y,
        strokeColor: activeColor === '#ffffff' ? '#000000' : activeColor,
        strokeWidth: 2.5,
      };
      updateCurrentPageCommit((p) => ({
        ...p,
        addedItems: [...p.addedItems, shape],
      }));
      setSelectedId(id);
      setToolMode('select');
      return;
    }

    const finalW = w < 0.015 ? 0.18 : w;
    const finalH = h < 0.012 ? 0.08 : h;
    const id = nextEditId(draw.mode);
    const shapeType =
      draw.mode === 'whiteout'
        ? 'whiteout'
        : draw.mode === 'ellipse'
          ? 'ellipse'
          : 'rect';
    const shape: AddedShapeItem = {
      id,
      kind: 'added-shape',
      shapeType,
      pageIndex: currentPage,
      x: clamp(minX, 0, 1 - finalW),
      y: clamp(minY, 0, 1 - finalH),
      width: finalW,
      height: finalH,
      strokeColor:
        shapeType === 'whiteout'
          ? '#ffffff'
          : activeColor === '#ffffff'
            ? '#1d4ed8'
            : activeColor,
      fillColor: shapeType === 'whiteout' ? '#ffffff' : undefined,
      strokeWidth: shapeType === 'whiteout' ? 0 : 2.2,
    };
    updateCurrentPageCommit((p) => ({
      ...p,
      addedItems: [...p.addedItems, shape],
    }));
    setSelectedId(id);
    setToolMode('select');
  };

  type ItemGestureAction =
    | 'move'
    | 'resize-se'
    | 'resize-nw'
    | 'resize-ne'
    | 'resize-sw'
    | 'resize-w'
    | 'resize-e';

  const itemGestureRef = useRef<{
    pointerId: number;
    itemId: string;
    itemCategory: 'existing-text' | 'existing-image' | 'added';
    action: ItemGestureAction;
    startClientX: number;
    startClientY: number;
    beforeDocSnapshot: DocumentEditState;
    moved: boolean;
    origBox: {
      x: number;
      y: number;
      width: number;
      height: number;
      x1?: number;
      y1?: number;
      x2?: number;
      y2?: number;
      points?: InkPoint[];
    };
  } | null>(null);

  const touchTapRef = useRef<{
    pointerId: number;
    itemId: string;
    startX: number;
    startY: number;
  } | null>(null);

  const beginItemGesture = (
    e: React.PointerEvent,
    params: {
      itemId: string;
      itemCategory: 'existing-text' | 'existing-image' | 'added';
      action: ItemGestureAction;
      forceDrag?: boolean;
      origBox: {
        x: number;
        y: number;
        width: number;
        height: number;
        x1?: number;
        y1?: number;
        x2?: number;
        y2?: number;
        points?: InkPoint[];
      };
    }
  ) => {
    if (toolMode !== 'select') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (
      editingTextId === params.itemId &&
      params.action === 'move' &&
      (e.target as HTMLElement).tagName === 'TEXTAREA'
    ) {
      return;
    }

    // On touch screens, allow natural 1-finger vertical scrolling over unselected items;
    // tapping (< 10px movement) selects / activates inline edit, and dragging selected items/handles locks pointer.
    if (
      e.pointerType === 'touch' &&
      params.action === 'move' &&
      !params.forceDrag &&
      selectedId !== params.itemId
    ) {
      e.stopPropagation();
      touchTapRef.current = {
        pointerId: e.pointerId,
        itemId: params.itemId,
        startX: e.clientX,
        startY: e.clientY,
      };
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (editingTextId && editingTextId !== params.itemId) {
      pruneEmptyAddedTexts(editingTextId);
      setEditingTextId(null);
    }
    setSelectedId(params.itemId);

    itemGestureRef.current = {
      pointerId: e.pointerId,
      itemId: params.itemId,
      itemCategory: params.itemCategory,
      action: params.action,
      startClientX: e.clientX,
      startClientY: e.clientY,
      beforeDocSnapshot: docStateRef.current,
      moved: false,
      origBox: {
        ...params.origBox,
        points: params.origBox.points?.map((p) => ({ ...p })),
      },
    };
  };

  const handleItemPointerMove = (e: React.PointerEvent) => {
    const g = itemGestureRef.current;
    const stage = pageStageRef.current;
    if (!g || !stage || g.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const distPx = Math.hypot(
      e.clientX - g.startClientX,
      e.clientY - g.startClientY
    );
    if (!g.moved && distPx < 5) return;
    if (!g.moved) {
      g.moved = true;
      if (g.action === 'move') {
        setEditingTextId(null);
      }
    }

    const rect = stage.getBoundingClientRect();
    const dx = (e.clientX - g.startClientX) / Math.max(1, rect.width);
    const dy = (e.clientY - g.startClientY) / Math.max(1, rect.height);
    const ob = g.origBox;

    const computeResized = () => {
      if (g.action === 'move') {
        return {
          x: clamp(ob.x + dx, 0, Math.max(0, 1 - ob.width)),
          y: clamp(ob.y + dy, 0, Math.max(0, 1 - ob.height)),
          width: ob.width,
          height: ob.height,
        };
      }
      let nx = ob.x;
      let ny = ob.y;
      let nw = ob.width;
      let nh = ob.height;
      if (g.action === 'resize-e') {
        nw = clamp(ob.width + dx, 0.08, 1 - ob.x);
      } else if (g.action === 'resize-w') {
        nw = clamp(ob.width - dx, 0.08, ob.x + ob.width);
        nx = ob.x + ob.width - nw;
      } else if (g.action === 'resize-se') {
        nw = clamp(ob.width + dx, 0.025, 1 - ob.x);
        nh = clamp(ob.height + dy, 0.02, 1 - ob.y);
      } else if (g.action === 'resize-sw') {
        nw = clamp(ob.width - dx, 0.025, ob.x + ob.width);
        nx = ob.x + ob.width - nw;
        nh = clamp(ob.height + dy, 0.02, 1 - ob.y);
      } else if (g.action === 'resize-ne') {
        nw = clamp(ob.width + dx, 0.025, 1 - ob.x);
        nh = clamp(ob.height - dy, 0.02, ob.y + ob.height);
        ny = ob.y + ob.height - nh;
      } else if (g.action === 'resize-nw') {
        nw = clamp(ob.width - dx, 0.025, ob.x + ob.width);
        nx = ob.x + ob.width - nw;
        nh = clamp(ob.height - dy, 0.02, ob.y + ob.height);
        ny = ob.y + ob.height - nh;
      }
      return { x: nx, y: ny, width: nw, height: nh };
    };

    const nextBox = computeResized();

    updateCurrentPageLive((page) => {
      if (g.itemCategory === 'existing-text') {
        return {
          ...page,
          existingTexts: page.existingTexts.map((t) =>
            t.id === g.itemId
              ? {
                  ...t,
                  x: nextBox.x,
                  y: nextBox.y,
                  width: nextBox.width,
                  styleModified:
                    t.styleModified || g.action === 'resize-e' || g.action === 'resize-w',
                }
              : t
          ),
        };
      }
      if (g.itemCategory === 'existing-image') {
        return {
          ...page,
          existingImages: page.existingImages.map((im) =>
            im.id === g.itemId ? { ...im, ...nextBox } : im
          ),
        };
      }
      return {
        ...page,
        addedItems: page.addedItems.map((ad) => {
          if (ad.id !== g.itemId) return ad;
          if (ad.kind === 'added-ink' && ob.points) {
            return {
              ...ad,
              points: ob.points.map((p) => ({
                x: clamp(p.x + dx, 0, 1),
                y: clamp(p.y + dy, 0, 1),
              })),
            };
          }
          if (ad.kind === 'added-shape' && ad.shapeType === 'line') {
            return {
              ...ad,
              x: nextBox.x,
              y: nextBox.y,
              x1: clamp((ob.x1 ?? ob.x) + dx, 0, 1),
              y1: clamp((ob.y1 ?? ob.y) + dy, 0, 1),
              x2: clamp((ob.x2 ?? ob.x + ob.width) + dx, 0, 1),
              y2: clamp((ob.y2 ?? ob.y + ob.height) + dy, 0, 1),
            };
          }
          return { ...ad, ...nextBox };
        }),
      };
    });
  };

  const finishItemGesture = (
    e: React.PointerEvent,
    options: { activateInlineTextOnClick?: boolean; isCancel?: boolean } = {}
  ) => {
    const tap = touchTapRef.current;
    if (tap && tap.pointerId === e.pointerId) {
      touchTapRef.current = null;
      if (!options.isCancel) {
        const dist = Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY);
        if (dist <= 10) {
          e.stopPropagation();
          if (editingTextId && editingTextId !== tap.itemId) {
            pruneEmptyAddedTexts(editingTextId);
            setEditingTextId(null);
          }
          setSelectedId(tap.itemId);
          if (options.activateInlineTextOnClick) {
            setEditingTextId(tap.itemId);
          }
        }
      }
      return;
    }

    const g = itemGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.stopPropagation();
    try {
      const el = e.currentTarget as HTMLElement;
      if (el.hasPointerCapture(e.pointerId)) {
        el.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    itemGestureRef.current = null;

    if (g.moved) {
      commitFromSnapshot(g.beforeDocSnapshot, docStateRef.current);
    } else if (options.activateInlineTextOnClick) {
      setEditingTextId(g.itemId);
    }
  };

  const loadUploadedImageFile = async (
    file: File
  ): Promise<{ dataUrl: string; aspectRatio: number }> => {
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode image'));
        el.src = objUrl;
      });
      const nw = Math.max(1, img.naturalWidth || img.width || 300);
      const nh = Math.max(1, img.naturalHeight || img.height || 200);
      const scale = Math.min(1, 1200 / Math.max(nw, nh));
      const clamped = clampDimensionsForWebKit(
        Math.max(1, Math.round(nw * scale)),
        Math.max(1, Math.round(nh * scale))
      );
      const c = document.createElement('canvas');
      c.width = clamped.width;
      c.height = clamped.height;
      const ctx = c.getContext('2d');
      ctx?.drawImage(img, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/png');
      c.width = 0;
      c.height = 0;
      return { dataUrl, aspectRatio: nw / nh };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  };

  const handleAddImageInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { dataUrl, aspectRatio } = await loadUploadedImageFile(file);
      const pageAspect = pageSizePt.width / Math.max(1, pageSizePt.height);
      const width = 0.3;
      const height = clamp((width * pageAspect) / Math.max(0.2, aspectRatio), 0.05, 0.5);
      const id = nextEditId('added-img');
      const item: AddedImageItem = {
        id,
        kind: 'added-image',
        pageIndex: currentPage,
        x: 0.5 - width / 2,
        y: 0.42 - height / 2,
        width,
        height,
        imageDataUrl: dataUrl,
      };
      updateCurrentPageCommit((p) => ({
        ...p,
        addedItems: [...p.addedItems, item],
      }));
      setSelectedId(id);
      setToolMode('select');
    } catch {
      // ignore invalid image
    }
  };

  const handleReplaceImageInput = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedId) return;
    try {
      const { dataUrl } = await loadUploadedImageFile(file);
      const targetId = selectedId;
      updateCurrentPageCommit((p) => ({
        ...p,
        existingImages: p.existingImages.map((im) =>
          im.id === targetId
            ? { ...im, imageDataUrl: dataUrl, replaced: true }
            : im
        ),
        addedItems: p.addedItems.map((ad) =>
          ad.id === targetId && ad.kind === 'added-image'
            ? { ...ad, imageDataUrl: dataUrl }
            : ad
        ),
      }));
    } catch {
      // ignore
    }
  };

  const selectedDescriptor = useMemo(() => {
    if (!selectedId) return null;

    const exText = currentPageState.existingTexts.find(
      (t) => t.id === selectedId && !t.deleted
    );
    if (exText) {
      return {
        category: 'existing-text' as const,
        id: exText.id,
        x: exText.x,
        y: exText.y,
        width: exText.width,
        height: exText.height,
        textItem: exText,
      };
    }

    const exImg = currentPageState.existingImages.find(
      (im) => im.id === selectedId && !im.deleted
    );
    if (exImg) {
      return {
        category: 'existing-image' as const,
        id: exImg.id,
        x: exImg.x,
        y: exImg.y,
        width: exImg.width,
        height: exImg.height,
        imageItem: exImg,
      };
    }

    const added = currentPageState.addedItems.find((a) => a.id === selectedId);
    if (!added) return null;

    if (added.kind === 'added-ink') {
      const xs = added.points.map((p) => p.x);
      const ys = added.points.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      return {
        category: 'added-ink' as const,
        id: added.id,
        x: minX,
        y: minY,
        width: Math.max(0.03, maxX - minX),
        height: Math.max(0.03, maxY - minY),
        addedItem: added,
      };
    }

    return {
      category: added.kind,
      id: added.id,
      x: added.x,
      y: added.y,
      width: added.width,
      height: added.height,
      addedItem: added,
    };
  }, [selectedId, currentPageState]);

  const pxScale = stageCssSize.width / Math.max(1, pageSizePt.width);
  const shapesActive = SHAPE_MODES.has(toolMode);
  const showToolColorDots =
    toolMode === 'pen' ||
    toolMode === 'text' ||
    toolMode === 'rect' ||
    toolMode === 'ellipse' ||
    toolMode === 'line';

  return (
    <div className="space-y-3" data-testid="edit-pdf-studio">
      <input
        ref={addImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/bmp"
        onChange={handleAddImageInput}
        data-testid="edit-add-image-input"
        className="hidden"
      />
      <input
        ref={replaceImageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/bmp"
        onChange={handleReplaceImageInput}
        data-testid="edit-replace-image-input"
        className="hidden"
      />

      {/* Sleek Floating Segmented Studio Toolbar */}
      <div
        role="toolbar"
        aria-label="PDF editing tools"
        data-testid="edit-pdf-toolbar"
        className="mx-auto flex w-full max-w-[860px] flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
      >
        <div
          role="group"
          aria-label="Canvas tools"
          className="flex flex-wrap items-center gap-1"
        >
          {(
            [
              { id: 'select', label: 'Select', icon: MousePointer },
              { id: 'text', label: 'Text', icon: Type },
              { id: 'image', label: 'Image', icon: ImagePlus },
              { id: 'pen', label: 'Draw', icon: PenTool },
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
            ] as const
          ).map((btn) => {
            const Icon = btn.icon;
            const isAction = btn.id === 'image';
            const active = !isAction && toolMode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-label={btn.label}
                title={btn.label}
                aria-pressed={isAction ? undefined : active}
                data-testid={`edit-tool-${btn.id}`}
                onClick={() => {
                  closeInlineEditor();
                  setShapesMenuOpen(false);
                  if (btn.id === 'image') {
                    addImageInputRef.current?.click();
                    return;
                  }
                  setToolMode(btn.id);
                }}
                className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition lg:min-h-9 lg:min-w-9 ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="sr-only sm:not-sr-only">{btn.label}</span>
              </button>
            );
          })}

          {/* Shapes & Lift Popover Menu */}
          <div ref={shapesMenuRef} className="relative">
            <button
              type="button"
              aria-label="Shapes"
              title="Shapes"
              aria-haspopup="menu"
              aria-expanded={shapesMenuOpen}
              data-testid="edit-tool-shapes"
              onClick={() => {
                closeInlineEditor();
                setShapesMenuOpen((v) => !v);
                if (!shapesActive) {
                  setToolMode(lastShapeMode);
                }
              }}
              className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition lg:min-h-9 lg:min-w-9 ${
                shapesActive
                  ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <Shapes className="h-3.5 w-3.5 shrink-0" />
              <span className="sr-only sm:not-sr-only">Shapes</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>

            {shapesMenuOpen && (
              <div
                role="menu"
                aria-label="Shapes and area tools"
                className="absolute left-0 top-full z-50 mt-1.5 min-w-[160px] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
              >
                {(
                  [
                    { id: 'rect', label: 'Rectangle', icon: Square },
                    { id: 'ellipse', label: 'Circle', icon: Circle },
                    { id: 'line', label: 'Line', icon: Minus },
                    { id: 'lift', label: 'Lift Area', icon: Scissors },
                  ] as const
                ).map((sh) => {
                  const Icon = sh.icon;
                  const active = toolMode === sh.id;
                  return (
                    <button
                      key={sh.id}
                      type="button"
                      role="menuitem"
                      data-testid={`edit-tool-${sh.id}`}
                      onClick={() => {
                        setLastShapeMode(sh.id);
                        setToolMode(sh.id);
                        setShapesMenuOpen(false);
                      }}
                      className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition lg:min-h-8 ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{sh.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Erase"
            title="Erase"
            aria-pressed={toolMode === 'whiteout'}
            data-testid="edit-tool-whiteout"
            onClick={() => {
              closeInlineEditor();
              setShapesMenuOpen(false);
              setToolMode('whiteout');
            }}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition lg:min-h-9 lg:min-w-9 ${
              toolMode === 'whiteout'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Eraser className="h-3.5 w-3.5 shrink-0" />
            <span className="sr-only sm:not-sr-only">Erase</span>
          </button>
        </div>

        {/* Right Cluster: Contextual Ink Swatches + Undo/Redo + Page Pill */}
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-1.5">
          {showToolColorDots && (
            <>
              <div
                className="flex flex-wrap items-center gap-0.5 sm:gap-1"
                role="group"
                aria-label="Ink color"
              >
                {COLOR_SWATCHES.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={c.label}
                    title={c.label}
                    onClick={() => setActiveColor(c.hex)}
                    className={`flex min-h-11 min-w-11 items-center justify-center rounded-full border transition lg:h-6 lg:min-h-6 lg:w-6 lg:min-w-6 ${
                      activeColor === c.hex
                        ? 'scale-105 border-indigo-600 ring-2 ring-indigo-500/25'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <span
                      className="h-5 w-5 rounded-full lg:h-4 lg:w-4"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                ))}
              </div>
              <span
                role="separator"
                aria-orientation="vertical"
                className="hidden h-4 border-l border-slate-200 sm:inline dark:border-slate-700"
              />
            </>
          )}

          <button
            type="button"
            aria-label="Undo edit"
            title="Undo (Ctrl+Z)"
            data-testid="edit-undo-btn"
            disabled={!canUndo}
            onClick={() => {
              setEditingTextId(null);
              undo();
            }}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label="Redo edit"
            title="Redo (Ctrl+Shift+Z)"
            data-testid="edit-redo-btn"
            disabled={!canRedo}
            onClick={() => {
              setEditingTextId(null);
              redo();
            }}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <span
            role="separator"
            aria-orientation="vertical"
            className="hidden h-4 border-l border-slate-200 sm:inline dark:border-slate-700"
          />

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 0}
              onClick={() => {
                closeInlineEditor();
                setCurrentPage((p) => Math.max(0, p - 1));
                setSelectedId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-8 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              data-testid="edit-page-indicator"
            >
              {currentPage + 1} / {pageCount}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => {
                closeInlineEditor();
                setCurrentPage((p) => Math.min(pageCount - 1, p + 1));
                setSelectedId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-8 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Calm Studio Canvas Backdrop + Crisp Elevated PDF Page Stage */}
      <div
        data-testid="visual-page-stage"
        className="flex justify-center rounded-2xl border border-slate-200/70 bg-slate-100/75 p-4 sm:p-6 dark:border-slate-800/80 dark:bg-slate-950/70"
      >
        <div
          ref={pageStageRef}
          data-testid="edit-pdf-page-stage"
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishStagePointerDraw}
          onPointerCancel={finishStagePointerDraw}
          style={{
            touchAction: toolMode === 'select' ? 'manipulation' : 'none',
          }}
          className={`relative w-full max-w-[820px] select-none rounded-md bg-white shadow-xl ring-1 ring-slate-900/5 ${
            toolMode === 'select' ? 'cursor-default' : 'cursor-crosshair'
          }`}
        >
          <canvas
            ref={pageCanvasRef}
            data-testid="edit-pdf-page-canvas"
            className="block h-auto w-full rounded-md"
          />

          {/* Pass 1 Live Preview: Source-Erasure Masks over original locations of active/modified items */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-md">
            {currentPageState.existingTexts
              .filter((txt) => editingTextId === txt.id || isExistingTextModified(txt))
              .map((txt) => (
                <div
                  key={`mask-${txt.id}`}
                  data-testid="live-source-mask"
                  style={{
                    left: `${txt.origX * 100}%`,
                    top: `${txt.origY * 100}%`,
                    width: `${txt.origW * 100}%`,
                    height: `${txt.origH * 100}%`,
                    backgroundColor: txt.backgroundMaskColor || '#ffffff',
                  }}
                  className="absolute"
                />
              ))}

            {currentPageState.existingImages
              .filter(isExistingImageModified)
              .map((img) => (
                <div
                  key={`mask-${img.id}`}
                  data-testid="live-source-mask"
                  style={{
                    left: `${img.origX * 100}%`,
                    top: `${img.origY * 100}%`,
                    width: `${img.origW * 100}%`,
                    height: `${img.origH * 100}%`,
                    backgroundColor: img.maskColor || '#ffffff',
                  }}
                  className="absolute"
                />
              ))}
          </div>

          {/* Pass 2 Live Layer: Existing PDF Embedded Images & Lifted Patches */}
          {currentPageState.existingImages
            .filter((img) => !img.deleted)
            .map((img) => {
              const isSelected = selectedId === img.id;
              const modified = isExistingImageModified(img);
              return (
                <div
                  key={img.id}
                  data-editable-item="true"
                  data-testid="existing-pdf-image"
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: img.id,
                      itemCategory: 'existing-image',
                      action: 'move',
                      origBox: {
                        x: img.x,
                        y: img.y,
                        width: img.width,
                        height: img.height,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) => finishItemGesture(e)}
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: `${img.x * 100}%`,
                    top: `${img.y * 100}%`,
                    width: `${img.width * 100}%`,
                    height: `${img.height * 100}%`,
                    touchAction:
                      toolMode === 'select'
                        ? isSelected
                          ? 'none'
                          : 'manipulation'
                        : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-15 rounded-[2px] transition-colors ${
                    toolMode === 'select' ? 'cursor-grab active:cursor-grabbing' : ''
                  } ${
                    isSelected
                      ? 'outline outline-2 outline-indigo-600 ring-3 ring-indigo-500/15'
                      : 'hover:outline hover:outline-1 hover:outline-indigo-500/50 hover:bg-indigo-500/[0.02]'
                  }`}
                >
                  {(modified || isSelected) && (
                    <img
                      src={img.imageDataUrl}
                      alt="Editable PDF graphic"
                      draggable={false}
                      className="pointer-events-none h-full w-full object-fill select-none"
                    />
                  )}

                  {isSelected && toolMode === 'select' && (
                    <>
                      {(
                        [
                          { act: 'resize-nw', cls: '-left-5 -top-5 lg:-left-3 lg:-top-3 cursor-nwse-resize' },
                          { act: 'resize-ne', cls: '-right-5 -top-5 lg:-right-3 lg:-top-3 cursor-nesw-resize' },
                          { act: 'resize-sw', cls: '-bottom-5 -left-5 lg:-bottom-3 lg:-left-3 cursor-nesw-resize' },
                          { act: 'resize-se', cls: '-bottom-5 -right-5 lg:-bottom-3 lg:-right-3 cursor-nwse-resize' },
                        ] as const
                      ).map((h) => (
                        <button
                          key={h.act}
                          type="button"
                          aria-label={`Resize image (${h.act})`}
                          data-testid={`img-${h.act}`}
                          onPointerDown={(e) =>
                            beginItemGesture(e, {
                              itemId: img.id,
                              itemCategory: 'existing-image',
                              action: h.act,
                              origBox: {
                                x: img.x,
                                y: img.y,
                                width: img.width,
                                height: img.height,
                              },
                            })
                          }
                          onPointerMove={handleItemPointerMove}
                          onPointerUp={(e) => finishItemGesture(e)}
                          onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                          style={{ touchAction: 'none' }}
                          className={`absolute z-30 flex h-11 w-11 items-center justify-center lg:h-6 lg:w-6 ${h.cls}`}
                        >
                          <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-indigo-600 shadow lg:h-3 lg:w-3" />
                        </button>
                      ))}
                    </>
                  )}
                </div>
              );
            })}

          {/* Pass 2 Live Layer: Existing PDF Text Blocks (Zero-shift outline + sub-point baseline matching!) */}
          {currentPageState.existingTexts
            .filter((txt) => !txt.deleted)
            .map((txt) => {
              const isSelected = selectedId === txt.id;
              const isEditing = editingTextId === txt.id;
              const modified = isExistingTextModified(txt);
              const scaledPx = Math.max(8, txt.fontSizePt * pxScale);
              const lineHeightVal = txt.lineHeight || 1.24;
              const ascentVal = txt.ascentRatio || 0.88;
              // Align CSS Line 1 baseline with the exact extracted PDF baseline
              const baselineOffsetPx =
                (ascentVal - (0.80 + (lineHeightVal - 1) / 2)) * scaledPx;
              const showOpaquePaper =
                !txt.transparentBg &&
                (isEditing ||
                  txt.width < txt.origW - 0.01 ||
                  Math.abs(txt.x - txt.origX) > 0.006 ||
                  Math.abs(txt.y - txt.origY) > 0.006 ||
                  txt.text.split('\n').length > txt.originalText.split('\n').length ||
                  txt.text.length > txt.originalText.length + 10);

              return (
                <div
                  key={txt.id}
                  data-editable-item="true"
                  data-testid="existing-pdf-text"
                  data-is-paragraph={(txt.lineCount ?? 1) > 1 ? 'true' : 'false'}
                  data-pdf-y={txt.y.toFixed(3)}
                  data-font-family={txt.fontFamily}
                  data-font-bold={String(txt.bold)}
                  data-font-italic={String(txt.italic)}
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: txt.id,
                      itemCategory: 'existing-text',
                      action: 'move',
                      origBox: {
                        x: txt.x,
                        y: txt.y,
                        width: txt.width,
                        height: txt.height,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) =>
                    finishItemGesture(e, { activateInlineTextOnClick: true })
                  }
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: `${txt.x * 100}%`,
                    top: `${txt.y * 100}%`,
                    width: `${txt.width * 100}%`,
                    minWidth:
                      isEditing && !txt.styleModified && txt.width < 0.28 && stageCssSize.width < 520
                        ? `min(28%, ${(1 - txt.x) * 100}%)`
                        : undefined,
                    minHeight: `${txt.height * 100}%`,
                    backgroundColor: showOpaquePaper
                      ? txt.backgroundMaskColor || '#ffffff'
                      : 'transparent',
                    touchAction:
                      toolMode === 'select'
                        ? isSelected && !isEditing
                          ? 'none'
                          : 'manipulation'
                        : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute rounded-[2px] transition-colors ${
                    isSelected
                      ? 'z-35 outline outline-2 outline-indigo-600/90 ring-3 ring-indigo-500/15'
                      : toolMode === 'select'
                        ? 'z-20 cursor-text hover:outline hover:outline-1 hover:outline-indigo-500/45 hover:bg-indigo-500/[0.025]'
                        : 'z-20'
                  }`}
                >
                  {isEditing ? (
                    <textarea
                      ref={inlineInputRef}
                      rows={Math.max(
                        txt.lineCount ?? 1,
                        txt.text.split('\n').length
                      )}
                      value={txt.text}
                      aria-label="Edit PDF text inline"
                      data-testid="inline-pdf-text-input"
                      onChange={(e) => {
                        const val = e.target.value;
                        syncInlineTextareaHeight(e.currentTarget);
                        updateCurrentPageCommit((p) => ({
                          ...p,
                          existingTexts: p.existingTexts.map((item) =>
                            item.id === txt.id ? { ...item, text: val } : item
                          ),
                        }));
                      }}
                      onKeyDown={(e) => {
                        if (isImeComposingKeyEvent(e)) return;
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setEditingTextId(null);
                          setSelectedId(null);
                        }
                      }}
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: lineHeightVal,
                        fontFamily: getPdfFontFamilyCss(txt.fontFamily),
                        fontWeight: txt.fontWeight ?? (txt.bold ? 700 : 400),
                        fontStyle: txt.italic ? 'italic' : 'normal',
                        color: txt.textColor,
                        backgroundColor: txt.transparentBg
                          ? 'transparent'
                          : txt.backgroundMaskColor || '#ffffff',
                        marginTop: `${baselineOffsetPx}px`,
                      }}
                      className="block w-full resize-none overflow-hidden border-0 p-0 focus:outline-none"
                    />
                  ) : modified ? (
                    <div
                      data-testid="modified-pdf-text-display"
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: lineHeightVal,
                        fontFamily: getPdfFontFamilyCss(txt.fontFamily),
                        fontWeight: txt.fontWeight ?? (txt.bold ? 700 : 400),
                        fontStyle: txt.italic ? 'italic' : 'normal',
                        color: txt.textColor,
                        marginTop: `${baselineOffsetPx}px`,
                      }}
                      className="whitespace-pre-wrap wrap-break-word p-0 select-none"
                    >
                      {txt.text}
                    </div>
                  ) : null}

                  {isSelected && toolMode === 'select' && (
                    <>
                      <button
                        type="button"
                        aria-label="Drag text block to move"
                        data-testid="move-selected-item-handle"
                        onPointerDown={(e) =>
                          beginItemGesture(e, {
                            itemId: txt.id,
                            itemCategory: 'existing-text',
                            action: 'move',
                            forceDrag: true,
                            origBox: {
                              x: txt.x,
                              y: txt.y,
                              width: txt.width,
                              height: txt.height,
                            },
                          })
                        }
                        onPointerMove={handleItemPointerMove}
                        onPointerUp={(e) => finishItemGesture(e)}
                        onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                        style={{ touchAction: 'none' }}
                        className="absolute -left-5 -top-5 z-30 flex h-11 w-11 cursor-grab items-center justify-center active:cursor-grabbing lg:-left-2.5 lg:-top-2.5 lg:h-5 lg:w-5"
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                          <Move className="h-2.5 w-2.5" />
                        </span>
                      </button>

                      {/* Horizontal Width Reflow Handles */}
                      <button
                        type="button"
                        aria-label="Resize text width left"
                        data-testid="text-resize-w"
                        onPointerDown={(e) =>
                          beginItemGesture(e, {
                            itemId: txt.id,
                            itemCategory: 'existing-text',
                            action: 'resize-w',
                            origBox: {
                              x: txt.x,
                              y: txt.y,
                              width: txt.width,
                              height: txt.height,
                            },
                          })
                        }
                        onPointerMove={handleItemPointerMove}
                        onPointerUp={(e) => finishItemGesture(e)}
                        onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                        style={{ touchAction: 'none' }}
                        className="absolute -left-5 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 cursor-ew-resize items-center justify-center lg:-left-2 lg:h-6 lg:w-4"
                      >
                        <span className="h-4 w-1.5 rounded-full border border-white bg-indigo-600 shadow-xs lg:h-3.5" />
                      </button>

                      <button
                        type="button"
                        aria-label="Resize text width right"
                        data-testid="text-resize-e"
                        onPointerDown={(e) =>
                          beginItemGesture(e, {
                            itemId: txt.id,
                            itemCategory: 'existing-text',
                            action: 'resize-e',
                            origBox: {
                              x: txt.x,
                              y: txt.y,
                              width: txt.width,
                              height: txt.height,
                            },
                          })
                        }
                        onPointerMove={handleItemPointerMove}
                        onPointerUp={(e) => finishItemGesture(e)}
                        onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                        style={{ touchAction: 'none' }}
                        className="absolute -right-5 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 cursor-ew-resize items-center justify-center lg:-right-2 lg:h-6 lg:w-4"
                      >
                        <span className="h-4 w-1.5 rounded-full border border-white bg-indigo-600 shadow-xs lg:h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            })}

          {/* Pass 3 Live Layer: User-Added Annotations in Exact Creation Order */}
          {currentPageState.addedItems.map((item) => {
            const isSelected = selectedId === item.id;

            if (item.kind === 'added-text') {
              const isEditing = editingTextId === item.id;
              const scaledPx = Math.max(9, item.fontSizePt * pxScale);
              const lineHeightVal = item.lineHeight || 1.24;

              return (
                <div
                  key={item.id}
                  data-editable-item="true"
                  data-testid="added-pdf-text"
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: item.id,
                      itemCategory: 'added',
                      action: 'move',
                      origBox: {
                        x: item.x,
                        y: item.y,
                        width: item.width,
                        height: item.height,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) =>
                    finishItemGesture(e, { activateInlineTextOnClick: true })
                  }
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    width: `${item.width * 100}%`,
                    minWidth:
                      isEditing && item.width < 0.28 && stageCssSize.width < 520
                        ? `min(28%, ${(1 - item.x) * 100}%)`
                        : undefined,
                    minHeight: `${item.height * 100}%`,
                    backgroundColor: item.backgroundColor || 'transparent',
                    touchAction:
                      toolMode === 'select'
                        ? isSelected && !isEditing
                          ? 'none'
                          : 'manipulation'
                        : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute rounded-[2px] ${
                    isSelected
                      ? 'z-35 outline outline-2 outline-indigo-600/90 ring-3 ring-indigo-500/15'
                      : 'z-25 hover:outline hover:outline-1 hover:outline-indigo-500/50'
                  }`}
                >
                  {isEditing ? (
                    <textarea
                      ref={inlineInputRef}
                      rows={Math.max(1, (item.text || ' ').split('\n').length)}
                      value={item.text}
                      placeholder="Type text..."
                      aria-label="Edit added text inline"
                      data-testid="inline-added-text-input"
                      onChange={(e) => {
                        const val = e.target.value;
                        syncInlineTextareaHeight(e.currentTarget);
                        updateCurrentPageCommit((p) => ({
                          ...p,
                          addedItems: p.addedItems.map((ad) =>
                            ad.id === item.id && ad.kind === 'added-text'
                              ? { ...ad, text: val }
                              : ad
                          ),
                        }));
                      }}
                      onKeyDown={(e) => {
                        if (isImeComposingKeyEvent(e)) return;
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          closeInlineEditor();
                          setSelectedId(null);
                        }
                      }}
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: lineHeightVal,
                        fontFamily: getPdfFontFamilyCss(item.fontFamily),
                        fontWeight: item.fontWeight ?? (item.bold ? 700 : 400),
                        fontStyle: item.italic ? 'italic' : 'normal',
                        color: item.textColor,
                      }}
                      className="block w-full resize-none overflow-hidden border-0 bg-white/85 p-0 placeholder:text-slate-400 focus:outline-none"
                    />
                  ) : (
                    <div
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: lineHeightVal,
                        fontFamily: getPdfFontFamilyCss(item.fontFamily),
                        fontWeight: item.fontWeight ?? (item.bold ? 700 : 400),
                        fontStyle: item.italic ? 'italic' : 'normal',
                        color: item.textColor,
                      }}
                      className="whitespace-pre-wrap wrap-break-word p-0 select-none"
                    >
                      {item.text}
                    </div>
                  )}

                  {isSelected && toolMode === 'select' && (
                    <>
                      <button
                        type="button"
                        aria-label="Drag added text to move"
                        data-testid="move-selected-item-handle"
                        onPointerDown={(e) =>
                          beginItemGesture(e, {
                            itemId: item.id,
                            itemCategory: 'added',
                            action: 'move',
                            forceDrag: true,
                            origBox: {
                              x: item.x,
                              y: item.y,
                              width: item.width,
                              height: item.height,
                            },
                          })
                        }
                        onPointerMove={handleItemPointerMove}
                        onPointerUp={(e) => finishItemGesture(e)}
                        onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                        style={{ touchAction: 'none' }}
                        className="absolute -left-5 -top-5 z-30 flex h-11 w-11 cursor-grab items-center justify-center active:cursor-grabbing lg:-left-2.5 lg:-top-2.5 lg:h-5 lg:w-5"
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow">
                          <Move className="h-2.5 w-2.5" />
                        </span>
                      </button>

                      <button
                        type="button"
                        aria-label="Resize added text width right"
                        data-testid="added-text-resize-e"
                        onPointerDown={(e) =>
                          beginItemGesture(e, {
                            itemId: item.id,
                            itemCategory: 'added',
                            action: 'resize-e',
                            origBox: {
                              x: item.x,
                              y: item.y,
                              width: item.width,
                              height: item.height,
                            },
                          })
                        }
                        onPointerMove={handleItemPointerMove}
                        onPointerUp={(e) => finishItemGesture(e)}
                        onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                        style={{ touchAction: 'none' }}
                        className="absolute -right-5 top-1/2 z-30 flex h-11 w-11 -translate-y-1/2 cursor-ew-resize items-center justify-center lg:-right-2 lg:h-6 lg:w-4"
                      >
                        <span className="h-4 w-1.5 rounded-full border border-white bg-indigo-600 shadow-xs lg:h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              );
            }

            if (item.kind === 'added-image') {
              return (
                <div
                  key={item.id}
                  data-editable-item="true"
                  data-testid="added-pdf-image"
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: item.id,
                      itemCategory: 'added',
                      action: 'move',
                      origBox: {
                        x: item.x,
                        y: item.y,
                        width: item.width,
                        height: item.height,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) => finishItemGesture(e)}
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    width: `${item.width * 100}%`,
                    height: `${item.height * 100}%`,
                    touchAction:
                      toolMode === 'select'
                        ? isSelected
                          ? 'none'
                          : 'manipulation'
                        : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-25 cursor-grab rounded-[2px] active:cursor-grabbing ${
                    isSelected
                      ? 'outline outline-2 outline-indigo-600 ring-3 ring-indigo-500/15'
                      : 'hover:outline hover:outline-1 hover:outline-indigo-500/50'
                  }`}
                >
                  <img
                    src={item.imageDataUrl}
                    alt="Added graphic"
                    draggable={false}
                    className="pointer-events-none h-full w-full object-fill select-none"
                  />
                  {isSelected && toolMode === 'select' && (
                    <button
                      type="button"
                      aria-label="Resize image"
                      data-testid="added-img-resize-se"
                      onPointerDown={(e) =>
                        beginItemGesture(e, {
                          itemId: item.id,
                          itemCategory: 'added',
                          action: 'resize-se',
                          origBox: {
                            x: item.x,
                            y: item.y,
                            width: item.width,
                            height: item.height,
                          },
                        })
                      }
                      onPointerMove={handleItemPointerMove}
                      onPointerUp={(e) => finishItemGesture(e)}
                      onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                      style={{ touchAction: 'none' }}
                      className="absolute -bottom-5 -right-5 z-30 flex h-11 w-11 cursor-nwse-resize items-center justify-center lg:-bottom-3 lg:-right-3 lg:h-6 lg:w-6"
                    >
                      <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-indigo-600 shadow lg:h-3 lg:w-3" />
                    </button>
                  )}
                </div>
              );
            }

            if (item.kind === 'added-shape') {
              if (item.shapeType === 'line') {
                const x1 = item.x1 ?? item.x;
                const y1 = item.y1 ?? item.y;
                const x2 = item.x2 ?? item.x + item.width;
                const y2 = item.y2 ?? item.y + item.height;
                const minX = Math.min(x1, x2);
                const minY = Math.min(y1, y2);
                const w = Math.max(0.02, Math.abs(x2 - x1));
                const h = Math.max(0.02, Math.abs(y2 - y1));
                return (
                  <svg
                    key={item.id}
                    data-editable-item="true"
                    data-testid="added-shape-line"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    onPointerDown={(e) =>
                      beginItemGesture(e, {
                        itemId: item.id,
                        itemCategory: 'added',
                        action: 'move',
                        origBox: {
                          x: minX,
                          y: minY,
                          width: w,
                          height: h,
                          x1,
                          y1,
                          x2,
                          y2,
                        },
                      })
                    }
                    onPointerMove={handleItemPointerMove}
                    onPointerUp={(e) => finishItemGesture(e)}
                    onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                    style={{
                      left: '0%',
                      top: '0%',
                      width: '100%',
                      height: '100%',
                      pointerEvents: 'none',
                    }}
                    className="absolute z-25 overflow-visible"
                  >
                    <line
                      x1={x1 * 100}
                      y1={y1 * 100}
                      x2={x2 * 100}
                      y2={y2 * 100}
                      stroke={item.strokeColor}
                      strokeWidth={isSelected ? 0.65 : 0.42}
                      strokeLinecap="round"
                      style={{
                        pointerEvents: toolMode === 'select' ? 'stroke' : 'none',
                        cursor: 'grab',
                      }}
                    />
                  </svg>
                );
              }

              return (
                <div
                  key={item.id}
                  data-editable-item="true"
                  data-testid={`added-shape-${item.shapeType}`}
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: item.id,
                      itemCategory: 'added',
                      action: 'move',
                      origBox: {
                        x: item.x,
                        y: item.y,
                        width: item.width,
                        height: item.height,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) => finishItemGesture(e)}
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    width: `${item.width * 100}%`,
                    height: `${item.height * 100}%`,
                    backgroundColor:
                      item.shapeType === 'whiteout'
                        ? '#ffffff'
                        : item.fillColor || 'transparent',
                    borderColor:
                      item.shapeType === 'whiteout'
                        ? isSelected
                          ? '#4f46e5'
                          : 'transparent'
                        : item.strokeColor,
                    borderWidth:
                      item.shapeType === 'whiteout'
                        ? isSelected
                          ? '1.5px'
                          : '0px'
                        : `${Math.max(2, item.strokeWidth)}px`,
                    borderStyle: 'solid',
                    borderRadius: item.shapeType === 'ellipse' ? '9999px' : '2px',
                    touchAction:
                      toolMode === 'select'
                        ? isSelected
                          ? 'none'
                          : 'manipulation'
                        : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-25 cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'ring-2 ring-indigo-500/25'
                      : item.shapeType === 'whiteout'
                        ? 'hover:outline hover:outline-1 hover:outline-dashed hover:outline-slate-300'
                        : ''
                  }`}
                >
                  {isSelected && toolMode === 'select' && (
                    <button
                      type="button"
                      aria-label="Resize shape"
                      onPointerDown={(e) =>
                        beginItemGesture(e, {
                          itemId: item.id,
                          itemCategory: 'added',
                          action: 'resize-se',
                          origBox: {
                            x: item.x,
                            y: item.y,
                            width: item.width,
                            height: item.height,
                          },
                        })
                      }
                      onPointerMove={handleItemPointerMove}
                      onPointerUp={(e) => finishItemGesture(e)}
                      onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                      style={{ touchAction: 'none' }}
                      className="absolute -bottom-5 -right-5 z-30 flex h-11 w-11 cursor-nwse-resize items-center justify-center lg:-bottom-3 lg:-right-3 lg:h-6 lg:w-6"
                    >
                      <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-indigo-600 shadow lg:h-3 lg:w-3" />
                    </button>
                  )}
                </div>
              );
            }

            if (item.kind === 'added-ink') {
              const xs = item.points.map((p) => p.x);
              const ys = item.points.map((p) => p.y);
              const minX = Math.min(...xs);
              const maxX = Math.max(...xs);
              const minY = Math.min(...ys);
              const maxY = Math.max(...ys);
              const polyPoints = item.points
                .map((p) => `${p.x * 100},${p.y * 100}`)
                .join(' ');
              return (
                <svg
                  key={item.id}
                  data-editable-item="true"
                  data-testid={
                    item.isHighlighter ? 'added-highlight-stroke' : 'added-pen-stroke'
                  }
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  onPointerDown={(e) =>
                    beginItemGesture(e, {
                      itemId: item.id,
                      itemCategory: 'added',
                      action: 'move',
                      origBox: {
                        x: minX,
                        y: minY,
                        width: Math.max(0.02, maxX - minX),
                        height: Math.max(0.02, maxY - minY),
                        points: item.points,
                      },
                    })
                  }
                  onPointerMove={handleItemPointerMove}
                  onPointerUp={(e) => finishItemGesture(e)}
                  onPointerCancel={(e) => finishItemGesture(e, { isCancel: true })}
                  style={{
                    left: '0%',
                    top: '0%',
                    width: '100%',
                    height: '100%',
                    pointerEvents: 'none',
                  }}
                  className="absolute z-25 overflow-visible"
                >
                  <polyline
                    fill="none"
                    points={polyPoints}
                    stroke={item.strokeColor}
                    strokeOpacity={item.isHighlighter ? 0.38 : 1}
                    strokeWidth={item.isHighlighter ? 2.2 : 0.45}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{
                      pointerEvents: toolMode === 'select' ? 'stroke' : 'none',
                      cursor: 'grab',
                    }}
                  />
                </svg>
              );
            }

            return null;
          })}

          {/* Live Draft Stroke / Marquee Preview */}
          {draftInk && draftInk.length > 0 && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 z-30 h-full w-full"
            >
              <polyline
                fill="none"
                points={draftInk.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                stroke={toolMode === 'highlight' ? '#facc15' : activeColor}
                strokeOpacity={toolMode === 'highlight' ? 0.38 : 1}
                strokeWidth={toolMode === 'highlight' ? 2.2 : 0.45}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}

          {draftBox && (
            <div
              data-testid="draft-marquee-box"
              style={{
                left: `${draftBox.x * 100}%`,
                top: `${draftBox.y * 100}%`,
                width: `${draftBox.width * 100}%`,
                height: `${draftBox.height * 100}%`,
              }}
              className={`pointer-events-none absolute z-30 ${
                toolMode === 'lift'
                  ? 'border-2 border-dashed border-purple-600 bg-purple-500/12'
                  : toolMode === 'whiteout'
                    ? 'border border-slate-300 bg-white'
                    : toolMode === 'text'
                      ? 'rounded-[2px] border-2 border-dashed border-indigo-600 bg-indigo-500/8'
                      : toolMode === 'ellipse'
                        ? 'rounded-full border-2 border-indigo-600 bg-indigo-500/8'
                        : 'border-2 border-indigo-600 bg-indigo-500/8'
              }`}
            />
          )}

          {/* Unclipped Contextual Formatting Popover (single-row scrollable on narrow screens + 1-tap Done!) */}
          {selectedDescriptor && toolMode === 'select' && (
            <div
              data-contextual-bar="true"
              data-testid="contextual-format-bar"
              style={{
                ...(selectedDescriptor.y * stageCssSize.height < 52
                  ? {
                      top: `calc(${Math.min(0.88, selectedDescriptor.y + selectedDescriptor.height) * 100}% + 8px)`,
                    }
                  : {
                      bottom: `calc(${(1 - selectedDescriptor.y) * 100}% + 8px)`,
                    }),
                ...(selectedDescriptor.x > 0.5
                  ? { right: '6px' }
                  : { left: '6px' }),
                maxWidth: 'calc(100% - 12px)',
              }}
              className="no-scrollbar absolute z-40 flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md lg:flex-wrap dark:border-slate-700 dark:bg-slate-900/95"
            >
              {(selectedDescriptor.category === 'existing-text' ||
                selectedDescriptor.category === 'added-text') && (
                <>
                  {(() => {
                    const txtObj =
                      selectedDescriptor.category === 'existing-text'
                        ? selectedDescriptor.textItem
                        : (selectedDescriptor.addedItem as AddedTextItem);

                    const applyTextPatch = (
                      patch: Partial<{
                        fontFamily: PdfFontFamily;
                        fontSizePt: number;
                        bold: boolean;
                        fontWeight: 400 | 600 | 700;
                        italic: boolean;
                        textColor: string;
                        backgroundColor?: string;
                      }>
                    ) => {
                      const normalizedPatch = {
                        ...patch,
                        ...(patch.fontSizePt !== undefined
                          ? {
                              fontSizePt: clamp(
                                Number.isFinite(patch.fontSizePt)
                                  ? Math.round(patch.fontSizePt * 10) / 10
                                  : txtObj.fontSizePt,
                                6,
                                72
                              ),
                            }
                          : {}),
                      };
                      updateCurrentPageCommit((p) => ({
                        ...p,
                        existingTexts: p.existingTexts.map((t) =>
                          t.id === txtObj.id
                            ? {
                                ...t,
                                ...normalizedPatch,
                                styleModified: true,
                              }
                            : t
                        ),
                        addedItems: p.addedItems.map((ad) =>
                          ad.id === txtObj.id && ad.kind === 'added-text'
                            ? { ...ad, ...normalizedPatch }
                            : ad
                        ),
                      }));
                    };

                    return (
                      <>
                        {/* Segmented Font Family Selector */}
                        <div className="flex shrink-0 items-center rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                          {(['sans', 'serif', 'mono'] as const).map((fam) => (
                            <button
                              key={fam}
                              type="button"
                              aria-pressed={txtObj.fontFamily === fam}
                              data-testid={`contextual-font-${fam}`}
                              onClick={() => applyTextPatch({ fontFamily: fam })}
                              className={`min-h-11 min-w-11 rounded-md px-2.5 text-[11px] font-semibold capitalize transition lg:min-h-7 lg:min-w-0 lg:px-2 ${
                                txtObj.fontFamily === fam
                                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                              }`}
                            >
                              {fam}
                            </button>
                          ))}
                        </div>

                        {/* 0.1pt-Preserving Font Size Stepper */}
                        <div className="flex shrink-0 items-center rounded-lg bg-slate-100 px-1 dark:bg-slate-800">
                          <button
                            type="button"
                            aria-label="Decrease font size"
                            data-testid="contextual-size-decrease"
                            onClick={() =>
                              applyTextPatch({
                                fontSizePt: Math.max(
                                  6,
                                  Math.round((txtObj.fontSizePt - 1) * 10) / 10
                                ),
                              })
                            }
                            className="flex min-h-11 min-w-11 items-center justify-center text-slate-600 hover:text-slate-900 lg:h-7 lg:min-h-7 lg:w-6 lg:min-w-6 dark:text-slate-300"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          {fontSizeDraft !== null ? (
                            <input
                              type="text"
                              inputMode="decimal"
                              aria-label="Font size in points"
                              data-testid="contextual-font-size-input"
                              autoFocus
                              value={fontSizeDraft}
                              onChange={(e) => setFontSizeDraft(e.target.value)}
                              onBlur={() => {
                                const parsed = Number.parseFloat(
                                  fontSizeDraft.replace(/pt$/i, '').trim()
                                );
                                if (Number.isFinite(parsed)) {
                                  applyTextPatch({ fontSizePt: clamp(parsed, 6, 72) });
                                }
                                setFontSizeDraft(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  const parsed = Number.parseFloat(
                                    fontSizeDraft.replace(/pt$/i, '').trim()
                                  );
                                  if (Number.isFinite(parsed)) {
                                    applyTextPatch({ fontSizePt: clamp(parsed, 6, 72) });
                                  }
                                  setFontSizeDraft(null);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setFontSizeDraft(null);
                                }
                              }}
                              className="min-h-10 w-14 rounded bg-white px-1 text-center text-base font-semibold tabular-nums text-slate-900 focus:outline-none lg:h-6 lg:min-h-6 lg:w-12 lg:text-[11px] dark:bg-slate-900 dark:text-white"
                            />
                          ) : (
                            <button
                              type="button"
                              data-testid="contextual-font-size"
                              title="Click to enter custom font size (6–72pt)"
                              onClick={() =>
                                setFontSizeDraft(
                                  String(Math.round(txtObj.fontSizePt * 10) / 10)
                                )
                              }
                              className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 text-center text-[11px] font-semibold tabular-nums text-slate-700 hover:text-indigo-600 lg:min-h-7 lg:min-w-10 dark:text-slate-200 dark:hover:text-indigo-400"
                            >
                              {formatPtLabel(txtObj.fontSizePt)}
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Increase font size"
                            data-testid="contextual-size-increase"
                            onClick={() =>
                              applyTextPatch({
                                fontSizePt: Math.min(
                                  72,
                                  Math.round((txtObj.fontSizePt + 1) * 10) / 10
                                ),
                              })
                            }
                            className="flex min-h-11 min-w-11 items-center justify-center text-slate-600 hover:text-slate-900 lg:h-7 lg:min-h-7 lg:w-6 lg:min-w-6 dark:text-slate-300"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>

                        {/* Bold & Italic Toggles */}
                        <button
                          type="button"
                          aria-label="Toggle bold"
                          aria-pressed={txtObj.bold}
                          data-testid="contextual-bold-btn"
                          onClick={() =>
                            applyTextPatch({
                              bold: !txtObj.bold,
                              fontWeight: !txtObj.bold ? 700 : 400,
                            })
                          }
                          className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg transition lg:h-7 lg:min-h-7 lg:w-7 lg:min-w-7 ${
                            txtObj.bold
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Bold className="h-3.5 w-3.5" />
                        </button>

                        <button
                          type="button"
                          aria-label="Toggle italic"
                          aria-pressed={txtObj.italic}
                          data-testid="contextual-italic-btn"
                          onClick={() => applyTextPatch({ italic: !txtObj.italic })}
                          className={`flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg transition lg:h-7 lg:min-h-7 lg:w-7 lg:min-w-7 ${
                            txtObj.italic
                              ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Italic className="h-3.5 w-3.5" />
                        </button>

                        {/* Exact Color Picker + Quick Swatches */}
                        <input
                          type="color"
                          aria-label="Exact text ink color"
                          data-testid="contextual-color-input"
                          value={
                            /^#[0-9a-f]{6}$/i.test(txtObj.textColor)
                              ? txtObj.textColor
                              : '#000000'
                          }
                          onChange={(e) => applyTextPatch({ textColor: e.target.value })}
                          className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-transparent p-1 lg:h-7 lg:w-7 lg:p-0.5 dark:border-slate-700"
                        />

                        {selectedDescriptor.category === 'added-text' && (
                          <button
                            type="button"
                            aria-label="Duplicate text box"
                            title="Duplicate"
                            onClick={() => {
                              const src = selectedDescriptor.addedItem as AddedTextItem;
                              const copyId = nextEditId('added-text');
                              updateCurrentPageCommit((p) => ({
                                ...p,
                                addedItems: [
                                  ...p.addedItems,
                                  {
                                    ...src,
                                    id: copyId,
                                    x: clamp(src.x + 0.03, 0, 0.85),
                                    y: clamp(src.y + 0.03, 0, 0.92),
                                  },
                                ],
                              }));
                              setSelectedId(copyId);
                            }}
                            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 lg:h-7 lg:min-h-7 lg:w-7 lg:min-w-7 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    );
                  })()}
                </>
              )}

              {(selectedDescriptor.category === 'existing-image' ||
                selectedDescriptor.category === 'added-image') && (
                <button
                  type="button"
                  data-testid="replace-pdf-image-btn"
                  onClick={() => replaceImageInputRef.current?.click()}
                  className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-slate-100 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200 lg:min-h-7 lg:px-2.5 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Replace</span>
                </button>
              )}

              <button
                type="button"
                aria-label="Delete selected element"
                data-testid="contextual-delete-btn"
                onClick={() => deleteItemById(selectedDescriptor.id)}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-rose-50 px-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 lg:min-h-7 lg:min-w-7 dark:bg-rose-950/50 dark:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                aria-label="Done editing element"
                data-testid="contextual-done-btn"
                onClick={() => {
                  closeInlineEditor();
                  setSelectedId(null);
                }}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900 px-2 text-xs font-semibold text-white hover:bg-slate-800 lg:hidden dark:bg-white dark:text-slate-900"
              >
                <Check className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EditPdfStudio;
