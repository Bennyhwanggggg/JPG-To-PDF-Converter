import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Bold,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Eraser,
  Eye,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer,
  Move,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  Scissors,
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

export function isExistingTextModified(item: ExtractedPdfTextItem): boolean {
  if (item.deleted) return true;
  if (item.text !== item.originalText) return true;
  if (Math.abs(item.x - item.origX) > 0.004) return true;
  if (Math.abs(item.y - item.origY) > 0.004) return true;
  return Boolean(
    (item as ExtractedPdfTextItem & { styleModified?: boolean }).styleModified
  );
}

export function isExistingImageModified(item: ExtractedPdfImageItem): boolean {
  if (item.deleted || item.isLiftedRegion) return true;
  if (Math.abs(item.x - item.origX) > 0.003) return true;
  if (Math.abs(item.y - item.origY) > 0.003) return true;
  if (Math.abs(item.width - item.origW) > 0.003) return true;
  if (Math.abs(item.height - item.origH) > 0.003) return true;
  return Boolean(
    (item as ExtractedPdfImageItem & { replaced?: boolean }).replaced
  );
}

/**
 * Builds the flat PDF export annotation array in strict 3-pass Z-order:
 *   Pass 1 ('source-mask'): Background masks erasing moved/edited/deleted original PDF text & images
 *   Pass 2 ('source-replacement'): Replacement text & images for modified/moved existing PDF items
 *   Pass 3 ('user'): User-added annotations (text, images, pen, highlighter, shapes, whiteout)
 *                    in exact creation order so user whiteouts/shapes placed over added items stay on top!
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

    // Existing PDF text blocks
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
          color: txt.textColor,
        });
      }
    }

    // Existing PDF embedded images & lifted marquee patches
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

    // User-added items in exact creation order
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
  { hex: '#0f172a', label: 'Slate Black' },
  { hex: '#1d4ed8', label: 'Royal Blue' },
  { hex: '#dc2626', label: 'Crimson Red' },
  { hex: '#059669', label: 'Emerald' },
  { hex: '#ffffff', label: 'White' },
] as const;

let editItemCounter = 0;
function nextEditId(prefix: string): string {
  editItemCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${editItemCounter}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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
    width: 720,
    height: 1018,
  });

  const [toolMode, setToolMode] = useState<EditToolMode>('select');
  const [highlightEditable, setHighlightEditable] = useState<boolean>(true);
  const [activeColor, setActiveColor] = useState<string>('#1d4ed8');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);

  // Live drawing preview states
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

  // Sync flat export annotations upward whenever state changes
  useEffect(() => {
    onAnnotationsChange(buildAnnotationsForExport(docState));
  }, [docState, onAnnotationsChange]);

  // Track stage CSS dimensions so font preview scales proportionally with page zoom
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

  // Load PDF document when bytes change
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
          void doc.destroy();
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
        void openedDoc.destroy();
      }
    };
  }, [pdfBytes, reset]);

  // Render current PDF page and extract existing editable PDF text & embedded images
  useEffect(() => {
    let cancelled = false;
    const canvas = pageCanvasRef.current;
    if (!pdfDoc || !canvas) return;

    const desiredW = Math.max(640, Math.round(pageStageRef.current?.clientWidth || 780));

    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW)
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

        // Only inspect existing elements once per page so user edits persist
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
      .catch(() => {
        // ignore cancelled render
      });

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, docStateRef, setPresentLive]);

  // Focus inline textarea when entering inline edit mode
  useEffect(() => {
    if (editingTextId && inlineInputRef.current) {
      inlineInputRef.current.focus();
      const len = inlineInputRef.current.value.length;
      inlineInputRef.current.setSelectionRange(len, len);
    }
  }, [editingTextId]);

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
      setEditingTextId(null);
      setSelectedId(null);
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

  // Stage pointer creation gestures (+Text, Lift Area, Pen, Highlight, Shapes, Whiteout)
  const stageDrawRef = useRef<{
    pointerId: number;
    mode: EditToolMode;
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
        setSelectedId(null);
        setEditingTextId(null);
      }
      return;
    }

    if (toolMode === 'text') {
      if (target.closest('[data-editable-item]')) return;
      e.preventDefault();
      const pt = stageNormCoords(e.clientX, e.clientY);
      const newId = nextEditId('added-text');
      const newText: AddedTextItem = {
        id: newId,
        kind: 'added-text',
        pageIndex: currentPage,
        x: clamp(pt.x, 0.02, 0.78),
        y: clamp(pt.y - 0.012, 0.02, 0.94),
        width: 0.28,
        height: 0.04,
        text: 'New text',
        fontSizePt: 15,
        fontFamily: 'sans',
        bold: false,
        textColor: activeColor === '#ffffff' ? '#0f172a' : activeColor,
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

    if (
      toolMode === 'lift' ||
      toolMode === 'pen' ||
      toolMode === 'highlight' ||
      toolMode === 'rect' ||
      toolMode === 'ellipse' ||
      toolMode === 'line' ||
      toolMode === 'whiteout'
    ) {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      const pt = stageNormCoords(e.clientX, e.clientY);
      stageDrawRef.current = {
        pointerId: e.pointerId,
        mode: toolMode,
        startX: pt.x,
        startY: pt.y,
        points: [pt],
      };
      if (toolMode === 'pen' || toolMode === 'highlight') {
        setDraftInk([pt]);
      } else {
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
            ? '#0f172a'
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
        strokeColor: activeColor === '#ffffff' ? '#0f172a' : activeColor,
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

  // Drag / Resize existing or added items
  const itemGestureRef = useRef<{
    pointerId: number;
    itemId: string;
    itemCategory: 'existing-text' | 'existing-image' | 'added';
    action: 'move' | 'resize-se' | 'resize-nw' | 'resize-ne' | 'resize-sw';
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

  const beginItemGesture = (
    e: React.PointerEvent,
    params: {
      itemId: string;
      itemCategory: 'existing-text' | 'existing-image' | 'added';
      action: 'move' | 'resize-se' | 'resize-nw' | 'resize-ne' | 'resize-sw';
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
    // Allow normal cursor interaction inside active inline textarea
    if (
      editingTextId === params.itemId &&
      params.action === 'move' &&
      (e.target as HTMLElement).tagName === 'TEXTAREA'
    ) {
      return;
    }

    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    setSelectedId(params.itemId);
    if (editingTextId && editingTextId !== params.itemId) {
      setEditingTextId(null);
    }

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
    if (!g.moved && distPx < 4) return;
    if (!g.moved) {
      g.moved = true;
      setEditingTextId(null);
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
      if (g.action === 'resize-se') {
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
            t.id === g.itemId ? { ...t, x: nextBox.x, y: nextBox.y } : t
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
    options: { activateInlineTextOnClick?: boolean } = {}
  ) => {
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

  // Image file upload helper (for + Image and Replace Existing Image)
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
            ? ({ ...im, imageDataUrl: dataUrl, replaced: true } as ExtractedPdfImageItem)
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

  // Resolve currently selected item and its bounding box for the unclipped contextual format bar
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

  const activeTextCount = currentPageState.existingTexts.filter(
    (t) => !t.deleted
  ).length;
  const activeImageCount = currentPageState.existingImages.filter(
    (i) => !i.deleted
  ).length;

  const pxScale = stageCssSize.width / Math.max(1, pageSizePt.width);

  const fontFamilyCss = (f: PdfFontFamily) =>
    f === 'serif'
      ? 'Georgia, "Times New Roman", serif'
      : f === 'mono'
        ? 'ui-monospace, SFMono-Regular, Menlo, monospace'
        : 'system-ui, -apple-system, sans-serif';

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

      {/* Floating Top WYSIWYG Toolbar */}
      <div
        className="rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        data-testid="edit-pdf-toolbar"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'select', label: 'Select', icon: MousePointer },
              { id: 'text', label: '+ Text', icon: Type },
              { id: 'image', label: '+ Image', icon: ImagePlus },
              { id: 'lift', label: 'Lift Area', icon: Scissors },
              { id: 'pen', label: 'Pen', icon: PenTool },
              { id: 'highlight', label: 'Highlight', icon: Highlighter },
              { id: 'rect', label: 'Rect', icon: Square },
              { id: 'ellipse', label: 'Circle', icon: Circle },
              { id: 'line', label: 'Line', icon: Minus },
              { id: 'whiteout', label: 'Whiteout', icon: Eraser },
            ] as const
          ).map((btn) => {
            const Icon = btn.icon;
            const active = toolMode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                data-testid={`edit-tool-${btn.id}`}
                onClick={() => {
                  setEditingTextId(null);
                  if (btn.id === 'image') {
                    addImageInputRef.current?.click();
                    return;
                  }
                  setToolMode(btn.id);
                }}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        {/* Secondary Bar: Highlight Editable Toggle + Color Swatches + Undo/Redo + Page Nav */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="toggle-highlight-editable"
              onClick={() => setHighlightEditable((v) => !v)}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
                highlightEditable
                  ? 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Eye className="h-3.5 w-3.5 shrink-0" />
              <span>Highlight Editable</span>
            </button>

            <span
              className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              data-testid="detected-elements-badge"
            >
              {activeTextCount} text{activeTextCount === 1 ? '' : 's'} ·{' '}
              {activeImageCount} image{activeImageCount === 1 ? '' : 's'}
            </span>

            {/* Tool Color Swatches */}
            <div className="flex items-center gap-1" role="group" aria-label="Tool color">
              {COLOR_SWATCHES.filter((c) => c.hex !== '#ffffff').map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  aria-label={c.label}
                  onClick={() => setActiveColor(c.hex)}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border transition ${
                    activeColor === c.hex
                      ? 'scale-110 border-blue-600 ring-2 ring-blue-500/30'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  <span
                    className="h-4.5 w-4.5 rounded-full"
                    style={{ backgroundColor: c.hex }}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Undo edit"
              data-testid="edit-undo-btn"
              disabled={!canUndo}
              onClick={() => {
                setEditingTextId(null);
                undo();
              }}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo edit"
              data-testid="edit-redo-btn"
              disabled={!canRedo}
              onClick={() => {
                setEditingTextId(null);
                redo();
              }}
              className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Redo2 className="h-4 w-4" />
            </button>

            <div className="ml-1 flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 0}
                onClick={() => {
                  setCurrentPage((p) => Math.max(0, p - 1));
                  setSelectedId(null);
                  setEditingTextId(null);
                }}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span
                className="px-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200"
                data-testid="edit-page-indicator"
              >
                {currentPage + 1} / {pageCount}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => {
                  setCurrentPage((p) => Math.min(pageCount - 1, p + 1));
                  setSelectedId(null);
                  setEditingTextId(null);
                }}
                className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Contextual Hint Strip */}
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          {toolMode === 'select' &&
            'Click any existing PDF text on the page to edit inline, drag to reposition, or click an image to move, resize, or delete.'}
          {toolMode === 'text' &&
            'Click or tap anywhere on the PDF page to add a new inline text box.'}
          {toolMode === 'lift' &&
            'Drag a marquee box over any logo, stamp, or diagram on the page to lift and move it.'}
          {(toolMode === 'pen' || toolMode === 'highlight') &&
            'Draw directly on the page — switch to Select anytime to move or delete strokes.'}
          {(toolMode === 'rect' ||
            toolMode === 'ellipse' ||
            toolMode === 'line' ||
            toolMode === 'whiteout') &&
            'Drag directly on the page to place shape or whiteout mask.'}
        </p>
      </div>

      {/* Direct-on-Page WYSIWYG Stage */}
      <div
        data-testid="visual-page-stage"
        className="flex justify-center rounded-2xl border border-slate-200 bg-slate-100/80 p-2 sm:p-4 dark:border-slate-800 dark:bg-slate-950/70"
      >
        <div
          ref={pageStageRef}
          data-testid="edit-pdf-page-stage"
          data-page-inspected={currentPageState.inspected ? 'true' : 'false'}
          data-inspected-page={String(currentPage)}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={finishStagePointerDraw}
          onPointerCancel={finishStagePointerDraw}
          style={{
            touchAction: toolMode === 'select' ? 'manipulation' : 'none',
          }}
          className={`relative w-full max-w-[820px] select-none rounded-lg bg-white shadow-md ring-1 ring-slate-900/10 ${
            toolMode === 'select' ? 'cursor-default' : 'cursor-crosshair'
          }`}
        >
          {/* Base Rendered PDF Page */}
          <canvas
            ref={pageCanvasRef}
            data-testid="edit-pdf-page-canvas"
            className="block h-auto w-full rounded-lg"
          />

          {/* Pass 1 Live Preview: Source-Erasure Masks over original locations of modified/moved/deleted items */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
            {currentPageState.existingTexts
              .filter(isExistingTextModified)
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
                  onPointerCancel={(e) => finishItemGesture(e)}
                  style={{
                    left: `${img.x * 100}%`,
                    top: `${img.y * 100}%`,
                    width: `${img.width * 100}%`,
                    height: `${img.height * 100}%`,
                    touchAction: toolMode === 'select' ? 'none' : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`scroll-mt-20 absolute z-15 ${
                    toolMode === 'select' ? 'cursor-grab active:cursor-grabbing' : ''
                  } ${
                    isSelected
                      ? 'rounded border-2 border-blue-600 ring-2 ring-blue-500/25'
                      : highlightEditable
                        ? 'rounded border border-dashed border-emerald-500/75 hover:border-emerald-600 hover:bg-emerald-500/5'
                        : 'hover:border hover:border-dashed hover:border-blue-500/60'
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
                          {
                            act: 'resize-nw',
                            cls: '-left-3 -top-3 cursor-nwse-resize',
                          },
                          {
                            act: 'resize-ne',
                            cls: '-right-3 -top-3 cursor-nesw-resize',
                          },
                          {
                            act: 'resize-sw',
                            cls: '-bottom-3 -left-3 cursor-nesw-resize',
                          },
                          {
                            act: 'resize-se',
                            cls: '-bottom-3 -right-3 cursor-nwse-resize',
                          },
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
                          onPointerCancel={(e) => finishItemGesture(e)}
                          style={{ touchAction: 'none' }}
                          className={`absolute z-30 flex h-6 w-6 items-center justify-center ${h.cls}`}
                        >
                          <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow" />
                        </button>
                      ))}
                    </>
                  )}
                </div>
              );
            })}

          {/* Pass 2 Live Layer: Existing PDF Text Blocks */}
          {currentPageState.existingTexts
            .filter((txt) => !txt.deleted)
            .map((txt) => {
              const isSelected = selectedId === txt.id;
              const isEditing = editingTextId === txt.id;
              const modified = isExistingTextModified(txt);
              const scaledPx = Math.max(10, txt.fontSizePt * pxScale);

              return (
                <div
                  key={txt.id}
                  data-editable-item="true"
                  data-testid="existing-pdf-text"
                  data-pdf-y={txt.y.toFixed(3)}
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
                  onPointerCancel={(e) => finishItemGesture(e)}
                  style={{
                    left: `${txt.x * 100}%`,
                    top: `${txt.y * 100}%`,
                    minWidth: `${txt.width * 100}%`,
                    minHeight: `${txt.height * 100}%`,
                    touchAction:
                      toolMode === 'select' && !isEditing ? 'none' : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`scroll-mt-20 absolute z-20 ${
                    isSelected
                      ? 'rounded border-2 border-blue-600 ring-2 ring-blue-500/20'
                      : highlightEditable
                        ? 'rounded border border-dashed border-blue-500/45 hover:border-blue-600 hover:bg-blue-500/5'
                        : 'hover:rounded hover:border hover:border-dashed hover:border-blue-500/60'
                  }`}
                >
                  {isEditing ? (
                    <textarea
                      ref={inlineInputRef}
                      rows={Math.max(1, txt.text.split('\n').length)}
                      value={txt.text}
                      aria-label="Edit PDF text inline"
                      data-testid="inline-pdf-text-input"
                      onChange={(e) => {
                        const val = e.target.value;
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
                        }
                      }}
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: 1.2,
                        fontFamily: fontFamilyCss(txt.fontFamily),
                        fontWeight: txt.bold ? 700 : 400,
                        color: txt.textColor,
                        backgroundColor: txt.backgroundMaskColor || '#ffffff',
                        minWidth: 'min(260px, 78vw)',
                        width: `${Math.max(180, Math.round(txt.text.length * Math.max(9, scaledPx * 0.62)))}px`,
                        maxWidth: `calc(${Math.max(15, (1 - txt.x) * 100)}vw - 24px)`,
                      }}
                      className="block resize-none rounded px-1.5 py-0.5 shadow-xs focus:outline-none"
                    />
                  ) : modified ? (
                    <div
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: 1.18,
                        fontFamily: fontFamilyCss(txt.fontFamily),
                        fontWeight: txt.bold ? 700 : 400,
                        color: txt.textColor,
                      }}
                      className="whitespace-pre px-0.5 select-none"
                    >
                      {txt.text}
                    </div>
                  ) : (
                    <span className="sr-only">{txt.text}</span>
                  )}

                  {/* Dedicated Drag Handle when selected so user can drag even while inline editing */}
                  {isSelected && toolMode === 'select' && (
                    <button
                      type="button"
                      aria-label="Drag text block to move"
                      data-testid="move-selected-item-handle"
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
                      onPointerUp={(e) => finishItemGesture(e)}
                      onPointerCancel={(e) => finishItemGesture(e)}
                      style={{ touchAction: 'none' }}
                      className="absolute -left-3 -top-3 z-30 flex h-6 w-6 cursor-grab items-center justify-center rounded-full bg-blue-600 text-white shadow active:cursor-grabbing"
                    >
                      <Move className="h-3 w-3" />
                    </button>
                  )}
                </div>
              );
            })}

          {/* Pass 3 Live Layer: User-Added Annotations in Exact Creation Order */}
          {currentPageState.addedItems.map((item) => {
            const isSelected = selectedId === item.id;

            if (item.kind === 'added-text') {
              const isEditing = editingTextId === item.id;
              const scaledPx = Math.max(11, item.fontSizePt * pxScale);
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
                  onPointerCancel={(e) => finishItemGesture(e)}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    backgroundColor: item.backgroundColor || 'transparent',
                    touchAction:
                      toolMode === 'select' && !isEditing ? 'none' : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-25 rounded px-1 py-0.5 ${
                    isSelected
                      ? 'border-2 border-blue-600 ring-2 ring-blue-500/20'
                      : 'border border-dashed border-blue-500/60 hover:border-blue-600'
                  }`}
                >
                  {isEditing ? (
                    <textarea
                      ref={inlineInputRef}
                      rows={Math.max(1, item.text.split('\n').length)}
                      value={item.text}
                      aria-label="Edit added text inline"
                      data-testid="inline-added-text-input"
                      onChange={(e) => {
                        const val = e.target.value;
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
                          setEditingTextId(null);
                        }
                      }}
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: 1.2,
                        fontFamily: fontFamilyCss(item.fontFamily),
                        fontWeight: item.bold ? 700 : 400,
                        color: item.textColor,
                        minWidth: '130px',
                      }}
                      className="block resize-none bg-white/90 px-1 py-0.5 focus:outline-none"
                    />
                  ) : (
                    <div
                      style={{
                        fontSize: `${scaledPx}px`,
                        lineHeight: 1.2,
                        fontFamily: fontFamilyCss(item.fontFamily),
                        fontWeight: item.bold ? 700 : 400,
                        color: item.textColor,
                      }}
                      className="whitespace-pre select-none"
                    >
                      {item.text}
                    </div>
                  )}

                  {isSelected && toolMode === 'select' && (
                    <button
                      type="button"
                      aria-label="Drag added text to move"
                      data-testid="move-selected-item-handle"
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
                      onPointerCancel={(e) => finishItemGesture(e)}
                      style={{ touchAction: 'none' }}
                      className="absolute -left-3 -top-3 z-30 flex h-6 w-6 cursor-grab items-center justify-center rounded-full bg-blue-600 text-white shadow"
                    >
                      <Move className="h-3 w-3" />
                    </button>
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
                  onPointerCancel={(e) => finishItemGesture(e)}
                  style={{
                    left: `${item.x * 100}%`,
                    top: `${item.y * 100}%`,
                    width: `${item.width * 100}%`,
                    height: `${item.height * 100}%`,
                    touchAction: toolMode === 'select' ? 'none' : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-25 cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'rounded border-2 border-blue-600 ring-2 ring-blue-500/20'
                      : 'rounded border border-dashed border-blue-500/50'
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
                      onPointerCancel={(e) => finishItemGesture(e)}
                      style={{ touchAction: 'none' }}
                      className="absolute -bottom-3 -right-3 z-30 flex h-6 w-6 cursor-nwse-resize items-center justify-center"
                    >
                      <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow" />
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
                    onPointerCancel={(e) => finishItemGesture(e)}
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
                  onPointerCancel={(e) => finishItemGesture(e)}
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
                          ? '#2563eb'
                          : '#cbd5e1'
                        : item.strokeColor,
                    borderWidth:
                      item.shapeType === 'whiteout'
                        ? isSelected
                          ? '2px'
                          : '1px'
                        : `${Math.max(2, item.strokeWidth)}px`,
                    borderStyle:
                      item.shapeType === 'whiteout' && !isSelected
                        ? 'dashed'
                        : 'solid',
                    borderRadius: item.shapeType === 'ellipse' ? '9999px' : '2px',
                    touchAction: toolMode === 'select' ? 'none' : 'auto',
                    pointerEvents: toolMode === 'select' ? 'auto' : 'none',
                  }}
                  className={`absolute z-25 cursor-grab active:cursor-grabbing ${
                    isSelected ? 'ring-2 ring-blue-500/30' : ''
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
                      onPointerCancel={(e) => finishItemGesture(e)}
                      style={{ touchAction: 'none' }}
                      className="absolute -bottom-3 -right-3 z-30 flex h-6 w-6 cursor-nwse-resize items-center justify-center"
                    >
                      <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow" />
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
                  onPointerCancel={(e) => finishItemGesture(e)}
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

          {/* Live Draft Stroke / Marquee Preview while dragging */}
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
              style={{
                left: `${draftBox.x * 100}%`,
                top: `${draftBox.y * 100}%`,
                width: `${draftBox.width * 100}%`,
                height: `${draftBox.height * 100}%`,
              }}
              className={`pointer-events-none absolute z-30 ${
                toolMode === 'lift'
                  ? 'border-2 border-dashed border-purple-600 bg-purple-500/15'
                  : toolMode === 'whiteout'
                    ? 'border border-slate-400 bg-white'
                    : toolMode === 'ellipse'
                      ? 'rounded-full border-2 border-blue-600 bg-blue-500/10'
                      : 'border-2 border-blue-600 bg-blue-500/10'
              }`}
            />
          )}

          {/* Unclipped Contextual Formatting & Action Bar (flips below when y < 0.22 & clamps horizontally!) */}
          {selectedDescriptor && toolMode === 'select' && (
            <div
              data-contextual-bar="true"
              data-testid="contextual-format-bar"
              style={{
                ...(selectedDescriptor.y < 0.22
                  ? {
                      top: `calc(${selectedDescriptor.y * 100}% + max(${selectedDescriptor.height * 100}%, 40px) + 8px)`,
                    }
                  : {
                      bottom: `calc(${(1 - selectedDescriptor.y) * 100}% + 8px)`,
                    }),
                ...(selectedDescriptor.x > 0.5
                  ? { right: '6px' }
                  : { left: '6px' }),
                maxWidth: 'calc(100% - 12px)',
              }}
              className="absolute z-40 flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
            >
              {/* Text Style Controls (Existing PDF Text or User-Added Text) */}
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
                        textColor: string;
                        backgroundColor?: string;
                      }>
                    ) => {
                      updateCurrentPageCommit((p) => ({
                        ...p,
                        existingTexts: p.existingTexts.map((t) =>
                          t.id === txtObj.id
                            ? ({
                                ...t,
                                ...patch,
                                styleModified: true,
                              } as ExtractedPdfTextItem)
                            : t
                        ),
                        addedItems: p.addedItems.map((ad) =>
                          ad.id === txtObj.id && ad.kind === 'added-text'
                            ? { ...ad, ...patch }
                            : ad
                        ),
                      }));
                    };

                    return (
                      <>
                        {/* Font Family Pills */}
                        {(['sans', 'serif', 'mono'] as const).map((fam) => (
                          <button
                            key={fam}
                            type="button"
                            onClick={() => applyTextPatch({ fontFamily: fam })}
                            className={`min-h-8 rounded-lg px-2 text-[11px] font-semibold capitalize transition ${
                              txtObj.fontFamily === fam
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {fam}
                          </button>
                        ))}

                        {/* Font Size Stepper */}
                        <div className="flex items-center rounded-lg bg-slate-100 px-1 dark:bg-slate-800">
                          <button
                            type="button"
                            aria-label="Decrease font size"
                            onClick={() =>
                              applyTextPatch({
                                fontSizePt: Math.max(8, Math.round(txtObj.fontSizePt - 2)),
                              })
                            }
                            className="flex h-8 w-7 items-center justify-center text-slate-700 hover:text-blue-600 dark:text-slate-200"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 text-center text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            {Math.round(txtObj.fontSizePt)}pt
                          </span>
                          <button
                            type="button"
                            aria-label="Increase font size"
                            onClick={() =>
                              applyTextPatch({
                                fontSizePt: Math.min(72, Math.round(txtObj.fontSizePt + 2)),
                              })
                            }
                            className="flex h-8 w-7 items-center justify-center text-slate-700 hover:text-blue-600 dark:text-slate-200"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Bold Toggle */}
                        <button
                          type="button"
                          aria-label="Toggle bold"
                          onClick={() => applyTextPatch({ bold: !txtObj.bold })}
                          className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                            txtObj.bold
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Bold className="h-3.5 w-3.5" />
                        </button>

                        {/* Color Swatches */}
                        {COLOR_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            aria-label={`Text color ${sw.label}`}
                            onClick={() => applyTextPatch({ textColor: sw.hex })}
                            className={`flex h-7 w-7 items-center justify-center rounded-full border ${
                              txtObj.textColor.toLowerCase() === sw.hex
                                ? 'border-blue-600 ring-2 ring-blue-500/30'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            <span
                              className="h-4.5 w-4.5 rounded-full border border-slate-200"
                              style={{ backgroundColor: sw.hex }}
                            />
                          </button>
                        ))}

                        {selectedDescriptor.category === 'added-text' && (
                          <button
                            type="button"
                            title="Duplicate text box"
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
                            className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-100 px-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </>
                    );
                  })()}
                </>
              )}

              {/* Image Replace Action */}
              {(selectedDescriptor.category === 'existing-image' ||
                selectedDescriptor.category === 'added-image') && (
                <button
                  type="button"
                  data-testid="replace-pdf-image-btn"
                  onClick={() => replaceImageInputRef.current?.click()}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Replace Image</span>
                </button>
              )}

              {/* Universal Delete Action */}
              <button
                type="button"
                aria-label="Delete selected element"
                data-testid="contextual-delete-btn"
                onClick={() => deleteItemById(selectedDescriptor.id)}
                className="inline-flex min-h-8 min-w-8 items-center justify-center gap-1 rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EditPdfStudio;
