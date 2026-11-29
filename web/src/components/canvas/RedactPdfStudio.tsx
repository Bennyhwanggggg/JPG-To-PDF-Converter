import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Redo2,
  Search,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { findTextRedactionMatches } from '../../lib/pdfCompressUnlockRedact';
import {
  isImeComposingKeyEvent,
  useCanvasKeyboardShortcuts,
  useUndoRedoHistory,
} from './canvasHistory';
import {
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export interface RedactBoxItem {
  id: string;
  pageIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string;
  matchedText?: string;
}

export interface RedactPdfStudioProps {
  pdfBytes: Uint8Array;
  onRedactionsChange: (config: {
    redactions: RedactBoxItem[];
    fillColor: '#000000' | '#ffffff';
  }) => void;
  onToast?: (
    type: 'success' | 'error' | 'info',
    title: string,
    detail?: string
  ) => void;
  controlsContainerRef?: React.RefObject<HTMLDivElement | null>;
}

const PII_PATTERNS: Array<{
  id: string;
  label: string;
  testId: string;
  pattern: string;
}> = [
  {
    id: 'email',
    label: '+ Email',
    testId: 'btn-pii-email',
    pattern: '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}',
  },
  {
    id: 'phone',
    label: '+ Phone',
    testId: 'btn-pii-phone',
    pattern: '(?:\\+?\\d{1,3}[\\s.-]?)?\\(?\\d{3}\\)?[\\s.-]?\\d{3}[\\s.-]?\\d{4}',
  },
  {
    id: 'ssn',
    label: '+ SSN',
    testId: 'btn-pii-ssn',
    pattern: '\\b\\d{3}-\\d{2}-\\d{4}\\b',
  },
  {
    id: 'card',
    label: '+ Card',
    testId: 'btn-pii-card',
    pattern: '\\b(?:\\d[ -]*?){13,16}\\b',
  },
];

let redactIdCounter = 0;
function nextRedactId(): string {
  redactIdCounter += 1;
  return `redact-${Date.now().toString(36)}-${redactIdCounter}`;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export const RedactPdfStudio: React.FC<RedactPdfStudioProps> = ({
  pdfBytes,
  onRedactionsChange,
  onToast,
  controlsContainerRef,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [fillColor, setFillColor] = useState<'#000000' | '#ffffff'>('#000000');
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [draftRect, setDraftRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const {
    present: redactions,
    canUndo,
    canRedo,
    commit,
    undo,
    redo,
    reset,
  } = useUndoRedoHistory<RedactBoxItem[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onRedactionsChange({ redactions, fillColor });
  }, [redactions, fillColor, onRedactionsChange]);

  useEffect(() => {
    let cancelled = false;
    let docRef: PDFDocumentProxy | null = null;
    reset([]);
    setCurrentPage(0);
    setSelectedBoxId(null);

    openPdfJsDocument(pdfBytes)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        docRef = doc;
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
      if (docRef) void docRef.destroy();
    };
  }, [pdfBytes, reset]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas) return;
    const desiredW = Math.max(640, Math.round(stageRef.current?.clientWidth || 760));
    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW).catch(() => {});
  }, [pdfDoc, currentPage]);

  const removeBoxById = useCallback(
    (id: string | null) => {
      if (!id) return;
      commit((curr) => curr.filter((r) => r.id !== id));
      if (selectedBoxId === id) setSelectedBoxId(null);
    },
    [commit, selectedBoxId]
  );

  useCanvasKeyboardShortcuts({
    onUndo: undo,
    onRedo: redo,
    onDeleteSelected: () => removeBoxById(selectedBoxId),
    onEscape: () => setSelectedBoxId(null),
  });

  const runSearchAndMark = async (
    query: string,
    useRegex = false,
    labelPrefix?: string
  ) => {
    if (!query.trim()) return;
    setIsSearching(true);
    try {
      const rawMatches = await findTextRedactionMatches(
        pdfBytes,
        query,
        {
          isRegex: useRegex,
          useRegex,
          labelPrefix,
        } as unknown as Parameters<typeof findTextRedactionMatches>[2]
      );

      if (rawMatches.length === 0) {
        onToast?.(
          'info',
          'No matches found',
          !useRegex
            ? `No occurrences of "${query}" were found in this PDF.`
            : 'No matching PII patterns found in this PDF.'
        );
        return;
      }

      const addedItems: RedactBoxItem[] = rawMatches.map((m) => {
        const matchLabel =
          (m as { text?: string; label?: string }).text ??
          (m as { label?: string }).label ??
          labelPrefix ??
          query;
        const x = Math.max(0, m.x - 0.004);
        const y = Math.max(0, m.y - 0.003);
        return {
          id: nextRedactId(),
          pageIndex: m.pageIndex,
          x,
          y,
          width: Math.min(1 - x, m.width + 0.008),
          height: Math.min(1 - y, m.height + 0.006),
          label: matchLabel,
          matchedText: matchLabel,
        };
      });

      commit((curr) => [...curr, ...addedItems]);
      setCurrentPage(rawMatches[0].pageIndex);
      onToast?.(
        'success',
        `Marked ${addedItems.length} redaction${addedItems.length === 1 ? '' : 's'}`,
        'Exporting permanently flattens & scrubs underlying text bytes.'
      );
    } catch (err) {
      onToast?.(
        'error',
        'Search failed',
        err instanceof Error ? err.message : 'Unable to search PDF text.'
      );
    } finally {
      setIsSearching(false);
    }
  };

  const drawGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);

  const stageNorm = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    return {
      x: clamp01((clientX - rect.left) / Math.max(1, rect.width)),
      y: clamp01((clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (
      target.closest('[data-redaction-box]') ||
      target.closest('[data-redact-remove]')
    ) {
      return;
    }
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const pt = stageNorm(e.clientX, e.clientY);
    drawGestureRef.current = {
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
    };
    setSelectedBoxId(null);
    setDraftRect({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drawGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    e.preventDefault();
    const pt = stageNorm(e.clientX, e.clientY);
    setDraftRect({
      x: Math.min(g.startX, pt.x),
      y: Math.min(g.startY, pt.y),
      width: Math.abs(pt.x - g.startX),
      height: Math.abs(pt.y - g.startY),
    });
  };

  const finishStagePointerDraw = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drawGestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    drawGestureRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    const pt = stageNorm(e.clientX, e.clientY);
    const x = Math.min(g.startX, pt.x);
    const y = Math.min(g.startY, pt.y);
    const width = Math.abs(pt.x - g.startX);
    const height = Math.abs(pt.y - g.startY);
    setDraftRect(null);

    if (width < 0.012 || height < 0.008) return;
    const id = nextRedactId();
    commit((curr) => [
      ...curr,
      { id, pageIndex: currentPage, x, y, width, height, label: 'Manual area' },
    ]);
    setSelectedBoxId(id);
  };

  const pageRedactions = redactions.filter((r) => r.pageIndex === currentPage);

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <div className="min-w-0 space-y-2.5">
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[160px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (isImeComposingKeyEvent(e)) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runSearchAndMark(searchQuery);
                  }
                }}
                placeholder="Search sensitive text across all pages..."
                data-testid="redact-search-input"
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white sm:text-sm"
              />
            </div>
            <button
              type="button"
              disabled={isSearching || !searchQuery.trim()}
              data-testid="btn-redact-search"
              onClick={() => void runSearchAndMark(searchQuery)}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-red-600 px-4 text-xs font-semibold text-white transition hover:bg-red-700 disabled:opacity-45 sm:text-sm"
            >
              Find &amp; Mark
            </button>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                1-Click PII:
              </span>
              {PII_PATTERNS.map((pii) => (
                <button
                  key={pii.id}
                  type="button"
                  data-testid={pii.testId}
                  onClick={() =>
                    void runSearchAndMark(
                      pii.pattern,
                      true,
                      pii.label.replace(/^\+\s*/, '')
                    )
                  }
                  className="min-h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {pii.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Undo redaction"
                data-testid="redact-undo-btn"
                disabled={!canUndo}
                onClick={undo}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Redo redaction"
                data-testid="redact-redo-btn"
                disabled={!canRedo}
                onClick={redo}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <Redo2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 0}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="ml-1 inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                Page {currentPage + 1} / {pageCount}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setCurrentPage((p) => Math.min(pageCount - 1, p + 1))}
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-100/80 p-2 sm:p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div
            ref={stageRef}
            data-testid="visual-page-stage"
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={finishStagePointerDraw}
            onPointerCancel={finishStagePointerDraw}
            style={{ touchAction: 'none' }}
            className="relative w-full max-w-[760px] cursor-crosshair select-none rounded-lg bg-white shadow-md ring-1 ring-slate-900/10"
          >
            <canvas ref={canvasRef} className="block h-auto w-full rounded-lg" />

            {pageRedactions.map((box) => {
              const selected = selectedBoxId === box.id;
              return (
                <div
                  key={box.id}
                  data-redaction-box="true"
                  data-testid="redaction-box"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedBoxId(box.id);
                  }}
                  style={{
                    left: `${box.x * 100}%`,
                    top: `${box.y * 100}%`,
                    width: `${box.width * 100}%`,
                    height: `${box.height * 100}%`,
                    backgroundColor:
                      fillColor === '#000000'
                        ? 'rgba(15, 23, 42, 0.88)'
                        : 'rgba(255, 255, 255, 0.94)',
                  }}
                  className={`group absolute z-20 cursor-pointer border-2 transition ${
                    selected
                      ? 'border-red-500 ring-2 ring-red-500/35'
                      : 'border-red-600/85 hover:border-red-500'
                  }`}
                >
                  <button
                    type="button"
                    data-redact-remove="true"
                    aria-label="Remove redaction box"
                    onClick={(e) => {
                      e.stopPropagation();
                      removeBoxById(box.id);
                    }}
                    className="absolute -right-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-red-600 text-white shadow"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}

            {draftRect && (
              <div
                style={{
                  left: `${draftRect.x * 100}%`,
                  top: `${draftRect.y * 100}%`,
                  width: `${draftRect.width * 100}%`,
                  height: `${draftRect.height * 100}%`,
                }}
                className="pointer-events-none absolute z-30 border-2 border-red-600 bg-red-600/25"
              />
            )}
          </div>
        </div>
      </div>

      <div
        ref={controlsContainerRef}
        className="min-w-0 space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
            <ShieldAlert className="h-4 w-4 text-red-600" />
            <span>Redaction Summary ({redactions.length})</span>
          </h2>
          {redactions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                commit([]);
                setSelectedBoxId(null);
              }}
              className="text-xs font-semibold text-red-600 hover:underline dark:text-red-400"
            >
              Clear All
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setFillColor('#000000')}
            className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition ${
              fillColor === '#000000'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            Blackout (#000)
          </button>
          <button
            type="button"
            onClick={() => setFillColor('#ffffff')}
            className={`min-h-11 rounded-xl border px-3 text-xs font-semibold transition ${
              fillColor === '#ffffff'
                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-400 dark:bg-blue-950/60 dark:text-blue-200'
                : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            Whiteout (#FFF)
          </button>
        </div>

        <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          Drag directly over any area on the page or search text above. Exporting flattens redacted pages into fresh bitmaps in a new PDF with scrubbed metadata so underlying text cannot be copied or extracted.
        </p>

        {redactions.length > 0 && (
          <ul className="max-h-60 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {redactions.map((item, idx) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-800"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(item.pageIndex);
                    setSelectedBoxId(item.id);
                  }}
                  className="truncate text-left font-medium text-slate-700 hover:text-blue-600 dark:text-slate-200"
                >
                  Page {item.pageIndex + 1}:{' '}
                  {item.matchedText ? `"${item.matchedText}"` : `Area #${idx + 1}`}
                </button>
                <button
                  type="button"
                  aria-label="Delete redaction item"
                  onClick={() => removeBoxById(item.id)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default RedactPdfStudio;
