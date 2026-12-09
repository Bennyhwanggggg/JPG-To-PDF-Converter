import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Redo2,
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  findTextRedactionMatches,
  type RedactionRegion,
} from '../../lib/pdfCompressUnlockRedact';
import { parseUrlDeepLinkParams } from '../../lib/urlDeepLinks';
import {
  isImeComposingKeyEvent,
  useCanvasKeyboardShortcuts,
  useUndoRedoHistory,
} from './canvasHistory';
import {
  cancelCanvasPdfRender,
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export interface RedactBoxItem extends RedactionRegion {
  id: string;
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

const PII_CHIPS: Array<{
  key: string;
  label: string;
  pattern: string;
  testId: string;
}> = [
  {
    key: 'email',
    label: 'Email',
    pattern: '[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}',
    testId: 'btn-pii-email',
  },
  {
    key: 'phone',
    label: 'Phone',
    pattern: '(?:\\+?\\d{1,3}[\\s.\\-]?)?\\(?\\d{2,4}\\)?[\\s.\\-]\\d{3,4}[\\s.\\-]\\d{3,4}',
    testId: 'btn-pii-phone',
  },
  {
    key: 'ssn',
    label: 'SSN',
    pattern: '\\b\\d{3}-\\d{2}-\\d{4}\\b',
    testId: 'btn-pii-ssn',
  },
  {
    key: 'card',
    label: 'Card',
    pattern: '\\b(?:\\d[ -]*?){13,16}\\b',
    testId: 'btn-pii-card',
  },
];

let redactIdCounter = 0;
function nextRedactId(): string {
  redactIdCounter += 1;
  return `redact-${Date.now().toString(36)}-${redactIdCounter}`;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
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
  const [searchQuery, setSearchQuery] = useState<string>(() =>
    typeof window !== 'undefined'
      ? (parseUrlDeepLinkParams(window.location.search).searchQuery ?? '')
      : '',
  );
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [fillColor, setFillColor] = useState<'#000000' | '#ffffff'>('#000000');
  const [interactionMode, setInteractionMode] = useState<'draw' | 'scroll'>('draw');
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
      .then(async (doc) => {
        if (cancelled) {
          void doc.destroy().catch(() => {});
          return;
        }
        docRef = doc;
        setPdfDoc(doc);
        setPageCount(doc.numPages);

        if (typeof window !== 'undefined') {
          const initialSearch = parseUrlDeepLinkParams(window.location.search).searchQuery;
          if (initialSearch) {
            const matches = await findTextRedactionMatches(pdfBytes, initialSearch);
            if (!cancelled && matches.length > 0) {
              const addedItems: RedactBoxItem[] = matches.map((m) => ({
                id: nextRedactId(),
                pageIndex: m.pageIndex,
                x: Math.max(0, m.x - 0.004),
                y: Math.max(0, m.y - 0.003),
                width: Math.min(1 - Math.max(0, m.x - 0.004), m.width + 0.008),
                height: Math.min(1 - Math.max(0, m.y - 0.003), m.height + 0.006),
                label: m.text,
                matchedText: m.text,
              }));
              reset(addedItems);
              setCurrentPage(matches[0].pageIndex);
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPdfDoc(null);
          setPageCount(1);
        }
      });

    return () => {
      cancelled = true;
      if (docRef) void docRef.destroy().catch(() => {});
    };
  }, [pdfBytes, reset]);

  useEffect(() => {
    const abortController = new AbortController();
    const canvas = canvasRef.current;
    if (!pdfDoc || !canvas) return;
    const desiredW = Math.max(640, Math.round(stageRef.current?.clientWidth || 760));
    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredW, abortController.signal).catch(
      () => {}
    );
    return () => {
      abortController.abort();
      cancelCanvasPdfRender(canvas);
    };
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

  const runSearchAndMark = async (query: string, useRegex = false, labelPrefix?: string) => {
    if (!query.trim()) return;
    setIsSearching(true);
    try {
      const matches = await findTextRedactionMatches(pdfBytes, query, {
        useRegex,
      });
      if (matches.length === 0) {
        onToast?.(
          'info',
          'No matches found',
          !useRegex
            ? `No occurrences of "${query}" were found.`
            : `No ${labelPrefix ?? 'PII'} matches found.`
        );
        return;
      }

      const addedItems: RedactBoxItem[] = matches.map((m) => ({
        id: nextRedactId(),
        pageIndex: m.pageIndex,
        x: Math.max(0, m.x - 0.004),
        y: Math.max(0, m.y - 0.003),
        width: Math.min(1 - Math.max(0, m.x - 0.004), m.width + 0.008),
        height: Math.min(1 - Math.max(0, m.y - 0.003), m.height + 0.006),
        label: m.text,
        matchedText: m.text,
      }));

      commit((curr) => [...curr, ...addedItems]);
      setCurrentPage(matches[0].pageIndex);
      onToast?.(
        'success',
        `Marked ${addedItems.length} match${addedItems.length === 1 ? '' : 'es'}`,
        'Exporting flattens redacted pages permanently.'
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
    if (interactionMode === 'scroll') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-redaction-box]') || target.closest('[data-redact-remove]')) {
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
      { id, pageIndex: currentPage, x, y, width, height },
    ]);
    setSelectedBoxId(id);
  };

  const pageRedactions = redactions.filter((r) => r.pageIndex === currentPage);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="space-y-3">
        <div className="mx-auto w-full max-w-[780px] space-y-2 rounded-2xl border border-slate-200/90 bg-white/95 p-2.5 shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (isImeComposingKeyEvent(e)) return;
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runSearchAndMark(searchQuery);
                  }
                }}
                placeholder="Find text across all pages..."
                data-testid="redact-search-input"
                className="min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none lg:min-h-10 lg:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <button
              type="button"
              disabled={isSearching || !searchQuery.trim()}
              data-testid="btn-redact-search"
              onClick={() => void runSearchAndMark(searchQuery)}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40 lg:min-h-10 dark:bg-white dark:text-slate-900"
            >
              Find &amp; Mark
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
              {PII_CHIPS.map((pii) => (
                  <button
                    key={pii.key}
                    type="button"
                    data-testid={pii.testId}
                    onClick={() => void runSearchAndMark(pii.pattern, true, pii.label)}
                    className="min-h-11 min-w-11 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 lg:min-h-8 lg:min-w-0 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    + {pii.label}
                  </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <div
                role="group"
                aria-label="Touch gesture mode"
                className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 lg:hidden dark:bg-slate-800"
              >
                <button
                  type="button"
                  data-testid="redact-mode-draw"
                  aria-pressed={interactionMode === 'draw'}
                  onClick={() => setInteractionMode('draw')}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    interactionMode === 'draw'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Square className="h-3.5 w-3.5" />
                  <span>Draw</span>
                </button>
                <button
                  type="button"
                  data-testid="redact-mode-scroll"
                  aria-pressed={interactionMode === 'scroll'}
                  onClick={() => setInteractionMode('scroll')}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    interactionMode === 'scroll'
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Hand className="h-3.5 w-3.5" />
                  <span>Scroll</span>
                </button>
              </div>

              <button
                type="button"
                aria-label="Undo redaction"
                data-testid="redact-undo-btn"
                disabled={!canUndo}
                onClick={undo}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Undo2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Redo redaction"
                data-testid="redact-redo-btn"
                disabled={!canRedo}
                onClick={redo}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Redo2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                aria-label="Previous page"
                disabled={currentPage <= 0}
                onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                className="ml-1 inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {currentPage + 1} / {pageCount}
              </span>
              <button
                type="button"
                aria-label="Next page"
                disabled={currentPage >= pageCount - 1}
                onClick={() => setCurrentPage((p) => Math.min(pageCount - 1, p + 1))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl border border-slate-200/70 bg-slate-100/75 p-4 sm:p-6 dark:border-slate-800/80 dark:bg-slate-950/70">
          <div
            ref={stageRef}
            data-testid="visual-page-stage"
            onPointerDown={handleStagePointerDown}
            onPointerMove={handleStagePointerMove}
            onPointerUp={finishStagePointerDraw}
            onPointerCancel={finishStagePointerDraw}
            style={{ touchAction: interactionMode === 'scroll' ? 'pan-y' : 'none' }}
            className={`relative w-full max-w-[760px] select-none rounded-md bg-white shadow-xl ring-1 ring-slate-900/5 ${
              interactionMode === 'scroll' ? 'cursor-grab' : 'cursor-crosshair'
            }`}
          >
            <canvas ref={canvasRef} className="block h-auto w-full rounded-md" />

            {pageRedactions.map((box) => {
              const selected = selectedBoxId === box.id;
              const nearRightEdge = box.x + box.width > 0.92;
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
                        ? 'rgba(15, 23, 42, 0.9)'
                        : 'rgba(255, 255, 255, 0.95)',
                  }}
                  className={`group absolute z-20 cursor-pointer border-2 transition ${
                    selected
                      ? 'border-rose-500 ring-2 ring-rose-500/35'
                      : 'border-rose-600/85 hover:border-rose-500'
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
                    className={`absolute -top-5 z-30 flex h-11 w-11 items-center justify-center lg:-top-2.5 lg:h-5 lg:w-5 ${
                      nearRightEdge ? '-right-2 lg:-right-2.5' : '-right-5 lg:-right-2.5'
                    }`}
                  >
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-white shadow">
                      <X className="h-3 w-3" />
                    </span>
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
                className="pointer-events-none absolute z-30 border-2 border-rose-600 bg-rose-600/20"
              />
            )}
          </div>
        </div>
      </div>

      <div
        ref={controlsContainerRef}
        className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
            <span>Redactions ({redactions.length})</span>
          </h2>
          {redactions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                commit([]);
                setSelectedBoxId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 lg:min-h-8 lg:min-w-0 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setFillColor('#000000')}
            className={`min-h-11 rounded-lg text-xs font-semibold transition lg:min-h-9 ${
              fillColor === '#000000'
                ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Blackout
          </button>
          <button
            type="button"
            onClick={() => setFillColor('#ffffff')}
            className={`min-h-11 rounded-lg text-xs font-semibold transition lg:min-h-9 ${
              fillColor === '#ffffff'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Whiteout
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Redacted pages flatten into fresh bitmaps with scrubbed metadata on export.
        </p>

        {redactions.length > 0 && (
          <ul className="max-h-56 space-y-1 overflow-y-auto pr-1 text-xs">
            {redactions.map((item, idx) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1 dark:bg-slate-800/70"
              >
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(item.pageIndex);
                    setSelectedBoxId(item.id);
                  }}
                  className="inline-flex min-h-11 min-w-0 flex-1 items-center truncate text-left font-medium text-slate-700 hover:text-indigo-600 lg:min-h-8 dark:text-slate-200"
                >
                  <span className="truncate">
                    p.{item.pageIndex + 1} · {item.matchedText ?? `Area ${idx + 1}`}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label="Delete redaction item"
                  onClick={() => removeBoxById(item.id)}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded text-slate-400 hover:text-rose-600 lg:h-6 lg:min-h-6 lg:w-6 lg:min-w-6"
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
