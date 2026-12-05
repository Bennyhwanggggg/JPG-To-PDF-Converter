import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Move,
  Redo2,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  renderTypedSignatureDataUrl,
  type PdfSignaturePlacement,
} from '../../lib/pdfEditAndSign';
import {
  SignatureCreatorPanel,
  type ActiveSignatureAsset,
} from './SignatureModal';
import {
  useCanvasKeyboardShortcuts,
  useUndoRedoHistory,
} from './canvasHistory';
import {
  cancelCanvasPdfRender,
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export interface PlacedSignatureItem extends PdfSignaturePlacement {
  id: string;
  pageIndex: number;
  aspectRatio: number;
}

export interface SignPdfStudioProps {
  pdfBytes: Uint8Array;
  onSignaturesChange: (
    signatures: PdfSignaturePlacement[],
    activeDraft: ActiveSignatureAsset | null
  ) => void;
  controlsContainerRef?: React.RefObject<HTMLDivElement | null>;
}

let sigIdSeq = 0;
function nextSigId(): string {
  sigIdSeq += 1;
  return `placed-sig-${Date.now().toString(36)}-${sigIdSeq}`;
}

function clamp(val: number, min: number, max: number): number {
  const safeMin = Number.isFinite(min) ? min : 0;
  const safeMax = Number.isFinite(max) ? Math.max(safeMin, max) : safeMin;
  if (!Number.isFinite(val)) return safeMin;
  return Math.max(safeMin, Math.min(safeMax, val));
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const SignPdfStudio: React.FC<SignPdfStudioProps> = ({
  pdfBytes,
  onSignaturesChange,
  controlsContainerRef,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(0);
  const [pageSizePt, setPageSizePt] = useState<{ width: number; height: number }>({
    width: 595.28,
    height: 841.89,
  });

  const [activeSignature, setActiveSignature] =
    useState<ActiveSignatureAsset | null>(null);
  const [signerName, setSignerName] = useState<string>('');
  const [dateText, setDateText] = useState<string>(todayIsoDate);
  const [includeCaption, setIncludeCaption] = useState<boolean>(false);
  const [applyToAllPages, setApplyToAllPages] = useState<boolean>(false);
  const [selectedSigId, setSelectedSigId] = useState<string | null>(null);

  const {
    present: placedSignatures,
    presentRef: placedSignaturesRef,
    canUndo,
    canRedo,
    setPresentLive,
    commit,
    commitFromSnapshot,
    undo,
    redo,
    reset,
  } = useUndoRedoHistory<PlacedSignatureItem[]>([]);

  const pageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onSignaturesChange(placedSignatures, activeSignature);
  }, [placedSignatures, activeSignature, onSignaturesChange]);

  useEffect(() => {
    let cancelled = false;
    let openedDoc: PDFDocumentProxy | null = null;

    reset([]);
    setSelectedSigId(null);
    setCurrentPage(0);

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

    const desiredWidth = Math.max(
      640,
      Math.round(pageStageRef.current?.clientWidth || 780)
    );

    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredWidth, abortController.signal)
      .then((metrics) => {
        if (!cancelled) {
          setPageSizePt({
            width: metrics.pageWidthPt,
            height: metrics.pageHeightPt,
          });
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      abortController.abort();
      cancelCanvasPdfRender(canvas);
    };
  }, [pdfDoc, currentPage]);

  const computeNormalizedHeight = useCallback(
    (normWidth: number, sigAspect: number): number => {
      const pageAspect = pageSizePt.width / Math.max(1, pageSizePt.height);
      const rawH = (normWidth * pageAspect) / Math.max(0.25, sigAspect);
      return clamp(rawH, 0.04, 0.28);
    },
    [pageSizePt]
  );

  const placeSignatureAt = useCallback(
    (
      asset: ActiveSignatureAsset,
      centerX: number,
      centerY: number,
      options: { scrollStageIntoView?: boolean; customWidth?: number } = {}
    ) => {
      const width = options.customWidth ?? 0.28;
      const height = computeNormalizedHeight(width, asset.aspectRatio);
      const x = clamp(centerX - width / 2, 0.02, Math.max(0.02, 0.98 - width));
      const y = clamp(centerY - height / 2, 0.02, Math.max(0.02, 0.98 - height));

      const id = nextSigId();
      const wantsCap = includeCaption || Boolean(signerName.trim());
      const newPlacement: PlacedSignatureItem = {
        id,
        pageIndex: currentPage,
        applyToAllPages,
        x,
        y,
        width,
        height,
        dataUrl: asset.dataUrl,
        aspectRatio: asset.aspectRatio,
        signerName: signerName.trim() || undefined,
        dateText: wantsCap ? dateText.trim() || undefined : undefined,
        includeCaption: wantsCap,
      };

      commit((prev) => [...prev, newPlacement]);
      setSelectedSigId(id);

      if (
        options.scrollStageIntoView &&
        typeof window !== 'undefined' &&
        window.innerWidth < 1024 &&
        pageStageRef.current
      ) {
        pageStageRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    },
    [
      computeNormalizedHeight,
      currentPage,
      applyToAllPages,
      signerName,
      dateText,
      includeCaption,
      commit,
    ]
  );

  const handlePlaceCenteredFromButton = useCallback(
    (sigOverride?: ActiveSignatureAsset) => {
      const asset = sigOverride ?? activeSignature;
      if (!asset) return;
      const samePageCount = placedSignaturesRef.current.filter(
        (s) => s.pageIndex === currentPage || s.applyToAllPages
      ).length;
      const offset = (samePageCount % 4) * 0.03;
      placeSignatureAt(asset, 0.62 + offset, 0.78 + offset, {
        scrollStageIntoView: true,
      });
    },
    [activeSignature, currentPage, placeSignatureAt, placedSignaturesRef]
  );

  const handlePlaceDateStamp = useCallback(() => {
    const rendered = renderTypedSignatureDataUrl(
      dateText.trim() || todayIsoDate(),
      'mono',
      '#0f172a'
    );
    if (!rendered) return;
    placeSignatureAt(
      {
        dataUrl: rendered.dataUrl,
        aspectRatio: rendered.aspectRatio,
        sourceMode: 'type',
        inkColor: '#0f172a',
      },
      0.76,
      0.82,
      { scrollStageIntoView: true, customWidth: 0.2 }
    );
  }, [dateText, placeSignatureAt]);

  const deleteSelectedSignature = useCallback(() => {
    if (!selectedSigId) return;
    const idToRemove = selectedSigId;
    commit((prev) => prev.filter((item) => item.id !== idToRemove));
    setSelectedSigId(null);
  }, [selectedSigId, commit]);

  useCanvasKeyboardShortcuts({
    onUndo: undo,
    onRedo: redo,
    onDeleteSelected: deleteSelectedSignature,
    onEscape: () => setSelectedSigId(null),
  });

  const stageTapRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = e.target as HTMLElement;
    if (
      target.closest('[data-placed-sig-root]') ||
      target.closest('[data-sig-context-bar]')
    ) {
      return;
    }
    stageTapRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const tap = stageTapRef.current;
    stageTapRef.current = null;
    if (!tap || tap.pointerId !== e.pointerId) return;

    const moved = Math.hypot(e.clientX - tap.startX, e.clientY - tap.startY);
    if (moved > 6) return;

    const stage = pageStageRef.current;
    if (!stage) return;

    if (activeSignature) {
      const rect = stage.getBoundingClientRect();
      const normX = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const normY = clamp((e.clientY - rect.top) / Math.max(1, rect.height), 0, 1);
      placeSignatureAt(activeSignature, normX, normY);
    } else {
      setSelectedSigId(null);
    }
  };

  const dragGestureRef = useRef<{
    pointerId: number;
    sigId: string;
    mode: 'move' | 'resize-nw' | 'resize-ne' | 'resize-sw' | 'resize-se';
    startClientX: number;
    startClientY: number;
    origItem: PlacedSignatureItem;
    beforeSnapshot: PlacedSignatureItem[];
    hasMoved: boolean;
  } | null>(null);

  const startSigInteraction = (
    e: React.PointerEvent,
    item: PlacedSignatureItem,
    mode: 'move' | 'resize-nw' | 'resize-ne' | 'resize-sw' | 'resize-se'
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setSelectedSigId(item.id);
    dragGestureRef.current = {
      pointerId: e.pointerId,
      sigId: item.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origItem: { ...item },
      beforeSnapshot: placedSignaturesRef.current,
      hasMoved: false,
    };
  };

  const handleSigPointerMove = (e: React.PointerEvent) => {
    const g = dragGestureRef.current;
    const stage = pageStageRef.current;
    if (!g || !stage || g.pointerId !== e.pointerId) return;
    e.stopPropagation();
    e.preventDefault();

    const rect = stage.getBoundingClientRect();
    const stageW = Math.max(1, rect.width);
    const stageH = Math.max(1, rect.height);
    const dx = (e.clientX - g.startClientX) / stageW;
    const dy = (e.clientY - g.startClientY) / stageH;

    if (
      !g.hasMoved &&
      Math.hypot(e.clientX - g.startClientX, e.clientY - g.startClientY) < 2
    ) {
      return;
    }
    g.hasMoved = true;

    setPresentLive((curr) =>
      curr.map((it) => {
        if (it.id !== g.sigId) return it;
        const o = g.origItem;
        if (g.mode === 'move') {
          return {
            ...it,
            x: clamp(o.x + dx, 0, Math.max(0, 1 - o.width)),
            y: clamp(o.y + dy, 0, Math.max(0, 1 - o.height)),
          };
        }

        const ratio = o.height / Math.max(0.01, o.width);
        let nextW = o.width;
        let nextX = o.x;
        let nextY = o.y;

        if (g.mode === 'resize-se') {
          nextW = clamp(o.width + dx, 0.06, Math.min(0.85, 1 - o.x));
        } else if (g.mode === 'resize-sw') {
          nextW = clamp(o.width - dx, 0.06, Math.min(0.85, o.x + o.width));
          nextX = o.x + o.width - nextW;
        } else if (g.mode === 'resize-ne') {
          nextW = clamp(o.width + dx, 0.06, Math.min(0.85, 1 - o.x));
          const nextH = nextW * ratio;
          nextY = clamp(o.y + o.height - nextH, 0, 1 - nextH);
        } else if (g.mode === 'resize-nw') {
          nextW = clamp(o.width - dx, 0.06, Math.min(0.85, o.x + o.width));
          nextX = o.x + o.width - nextW;
          const nextH = nextW * ratio;
          nextY = clamp(o.y + o.height - nextH, 0, 1 - nextH);
        }

        const nextH = clamp(nextW * ratio, 0.025, 1 - nextY);
        return {
          ...it,
          x: clamp(nextX, 0, 1 - nextW),
          y: clamp(nextY, 0, 1 - nextH),
          width: nextW,
          height: nextH,
        };
      })
    );
  };

  const finishSigInteraction = (e: React.PointerEvent) => {
    const g = dragGestureRef.current;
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
    dragGestureRef.current = null;
    if (g.hasMoved) {
      commitFromSnapshot(g.beforeSnapshot, placedSignaturesRef.current);
    }
  };

  const visiblePageSignatures = placedSignatures.filter(
    (sig) => sig.pageIndex === currentPage || sig.applyToAllPages
  );
  const selectedItem =
    visiblePageSignatures.find((s) => s.id === selectedSigId) ?? null;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
      <div ref={controlsContainerRef}>
        <SignatureCreatorPanel
          activeSignature={activeSignature}
          onSignatureChange={setActiveSignature}
          onPlaceSignatureOnPage={handlePlaceCenteredFromButton}
          onPlaceDateStampOnPage={handlePlaceDateStamp}
          signerName={signerName}
          onSignerNameChange={(val) => {
            setSignerName(val);
            if (val.trim()) setIncludeCaption(true);
            if (selectedSigId) {
              setPresentLive((curr) =>
                curr.map((s) =>
                  s.id === selectedSigId
                    ? {
                        ...s,
                        signerName: val.trim() || undefined,
                        includeCaption: Boolean(val.trim()) || includeCaption,
                      }
                    : s
                )
              );
            }
          }}
          dateText={dateText}
          onDateTextChange={(val) => {
            setDateText(val);
            if (selectedSigId) {
              setPresentLive((curr) =>
                curr.map((s) =>
                  s.id === selectedSigId
                    ? { ...s, dateText: val.trim() || undefined }
                    : s
                )
              );
            }
          }}
          includeCaption={includeCaption}
          onIncludeCaptionChange={(checked) => {
            setIncludeCaption(checked);
            if (selectedSigId) {
              commit((curr) =>
                curr.map((s) =>
                  s.id === selectedSigId
                    ? {
                        ...s,
                        includeCaption: checked,
                        signerName:
                          signerName.trim() || s.signerName || 'Authorized Signer',
                        dateText: dateText.trim() || s.dateText || todayIsoDate(),
                      }
                    : s
                )
              );
            }
          }}
          applyToAllPages={applyToAllPages}
          onApplyToAllPagesChange={(checked) => {
            setApplyToAllPages(checked);
            if (selectedSigId) {
              commit((curr) =>
                curr.map((s) =>
                  s.id === selectedSigId ? { ...s, applyToAllPages: checked } : s
                )
              );
            }
          }}
          pageCount={pageCount}
        />
      </div>

      <div className="space-y-3">
        <div
          role="toolbar"
          aria-label="Signature canvas toolbar"
          className="mx-auto flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-1.5 shadow-xs backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 0}
              onClick={() => {
                setCurrentPage((p) => Math.max(0, p - 1));
                setSelectedSigId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200"
              data-testid="sign-page-indicator"
            >
              {currentPage + 1} / {pageCount}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => {
                setCurrentPage((p) => Math.min(pageCount - 1, p + 1));
                setSelectedSigId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className="text-xs font-medium text-slate-500 dark:text-slate-400"
              data-testid="placed-signatures-count"
            >
              {placedSignatures.length === 0
                ? activeSignature
                  ? 'Tap page to place'
                  : 'Draw or type signature'
                : `${placedSignatures.length} placed`}
            </span>

            {placedSignatures.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  commit([]);
                  setSelectedSigId(null);
                }}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 lg:min-h-8 lg:min-w-0 lg:px-2 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}

            <span
              role="separator"
              aria-orientation="vertical"
              className="h-4 border-l border-slate-200 dark:border-slate-700"
            />

            <button
              type="button"
              aria-label="Undo signature action"
              title="Undo"
              data-testid="sign-undo-btn"
              disabled={!canUndo}
              onClick={undo}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo signature action"
              title="Redo"
              data-testid="sign-redo-btn"
              disabled={!canRedo}
              onClick={redo}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 disabled:opacity-35 lg:min-h-9 lg:min-w-9 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex justify-center rounded-2xl border border-slate-200/70 bg-slate-100/75 p-4 sm:p-6 dark:border-slate-800/80 dark:bg-slate-950/70">
          <div
            ref={pageStageRef}
            data-testid="visual-page-stage"
            onPointerDown={handleStagePointerDown}
            onPointerUp={handleStagePointerUp}
            className={`relative w-full max-w-[780px] select-none rounded-md bg-white shadow-xl ring-1 ring-slate-900/5 ${
              activeSignature ? 'cursor-copy' : 'cursor-default'
            }`}
          >
            <canvas
              ref={pageCanvasRef}
              data-testid="sign-pdf-page-canvas"
              className="block h-auto w-full rounded-md"
            />

            {visiblePageSignatures.length === 0 && (
              <div
                data-testid="signature-placement-box"
                data-signature-placeholder="true"
                style={{
                  left: '54%',
                  top: '76%',
                  width: '34%',
                  minHeight: '8.5%',
                }}
                className="pointer-events-none absolute z-10 flex flex-col items-center justify-center rounded-lg border border-dashed border-indigo-400/65 bg-indigo-50/35 px-2 py-1 text-center"
              >
                <span className="text-[11px] font-semibold text-indigo-700/90">
                  Signature Zone
                </span>
              </div>
            )}

            {visiblePageSignatures.map((sig) => {
              const isSelected = sig.id === selectedSigId;
              const captionPreview =
                sig.includeCaption !== false && (sig.signerName || sig.dateText)
                  ? [
                      sig.signerName ? `Signed by: ${sig.signerName}` : '',
                      sig.dateText ? `Date: ${sig.dateText}` : '',
                    ]
                      .filter(Boolean)
                      .join('  |  ')
                  : '';

              return (
                <div
                  key={sig.id}
                  data-placed-sig-root="true"
                  data-placed-signature="true"
                  data-testid="signature-placement-box"
                  onPointerDown={(e) => startSigInteraction(e, sig, 'move')}
                  onPointerMove={handleSigPointerMove}
                  onPointerUp={finishSigInteraction}
                  onPointerCancel={finishSigInteraction}
                  style={{
                    left: `${sig.x * 100}%`,
                    top: `${sig.y * 100}%`,
                    width: `${sig.width * 100}%`,
                    height: `${sig.height * 100}%`,
                    touchAction: 'none',
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                  }}
                  className={`group absolute z-20 cursor-grab active:cursor-grabbing ${
                    isSelected
                      ? 'rounded outline outline-2 outline-indigo-600 bg-indigo-500/5 ring-3 ring-indigo-500/15'
                      : 'rounded hover:outline hover:outline-1 hover:outline-indigo-500/50'
                  }`}
                >
                  <img
                    src={sig.dataUrl}
                    alt="Placed signature"
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain select-none"
                  />

                  {sig.applyToAllPages && (
                    <span className="pointer-events-none absolute -top-5 right-0 rounded bg-indigo-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-xs">
                      All Pages
                    </span>
                  )}

                  {captionPreview && (
                    <div className="pointer-events-none absolute left-0 top-full mt-0.5 max-w-full truncate rounded bg-white/90 px-1 text-[10px] font-medium text-slate-700 shadow-xs">
                      {captionPreview}
                    </div>
                  )}

                  {isSelected && (
                    <>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -left-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white shadow"
                      >
                        <Move className="h-3 w-3" />
                      </span>

                      {(
                        [
                          {
                            mode: 'resize-nw',
                            pos: '-left-5 -top-5 lg:-left-3 lg:-top-3 cursor-nwse-resize',
                          },
                          {
                            mode: 'resize-ne',
                            pos: '-right-5 -top-5 lg:-right-3 lg:-top-3 cursor-nesw-resize',
                          },
                          {
                            mode: 'resize-sw',
                            pos: '-bottom-5 -left-5 lg:-bottom-3 lg:-left-3 cursor-nesw-resize',
                          },
                          {
                            mode: 'resize-se',
                            pos: '-bottom-5 -right-5 lg:-bottom-3 lg:-right-3 cursor-nwse-resize',
                          },
                        ] as const
                      ).map((h) => (
                        <button
                          key={h.mode}
                          type="button"
                          aria-label={`Resize signature (${h.mode})`}
                          data-testid={`sig-${h.mode}`}
                          onPointerDown={(e) => startSigInteraction(e, sig, h.mode)}
                          onPointerMove={handleSigPointerMove}
                          onPointerUp={finishSigInteraction}
                          onPointerCancel={finishSigInteraction}
                          style={{
                            touchAction: 'none',
                            WebkitUserSelect: 'none',
                            userSelect: 'none',
                          }}
                          className={`absolute z-30 flex h-11 w-11 items-center justify-center lg:h-6 lg:w-6 ${h.pos}`}
                        >
                          <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-indigo-600 shadow lg:h-3 lg:w-3" />
                        </button>
                      ))}
                    </>
                  )}
                </div>
              );
            })}

            {selectedItem && (
              <div
                data-sig-context-bar="true"
                data-testid="sig-contextual-bar"
                style={{
                  ...(selectedItem.y < 0.24
                    ? {
                        top: `calc(${Math.min(0.88, selectedItem.y + selectedItem.height) * 100}% + 10px)`,
                      }
                    : {
                        bottom: `calc(${(1 - selectedItem.y) * 100}% + 10px)`,
                      }),
                  ...(selectedItem.x > 0.5
                    ? { right: '6px' }
                    : { left: '6px' }),
                  maxWidth: 'calc(100% - 12px)',
                }}
                className="no-scrollbar absolute z-40 flex items-center gap-1 overflow-x-auto rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-lg backdrop-blur-md lg:flex-wrap dark:border-slate-700 dark:bg-slate-900/95"
              >
                <button
                  type="button"
                  data-testid="sig-toggle-caption-btn"
                  onClick={() => {
                    const nextVal = !(
                      selectedItem.includeCaption !== false &&
                      Boolean(selectedItem.signerName || selectedItem.dateText)
                    );
                    setIncludeCaption(nextVal);
                    commit((curr) =>
                      curr.map((s) =>
                        s.id === selectedItem.id
                          ? {
                              ...s,
                              includeCaption: nextVal,
                              signerName:
                                signerName.trim() ||
                                s.signerName ||
                                'Authorized Signer',
                              dateText:
                                dateText.trim() || s.dateText || todayIsoDate(),
                            }
                          : s
                      )
                    );
                  }}
                  className={`min-h-11 shrink-0 rounded-lg px-3 text-xs font-semibold transition lg:min-h-8 lg:px-2.5 ${
                    selectedItem.includeCaption !== false &&
                    Boolean(selectedItem.signerName || selectedItem.dateText)
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Caption
                </button>

                <button
                  type="button"
                  data-testid="sig-duplicate-all-pages-btn"
                  onClick={() => {
                    const nextAll = !selectedItem.applyToAllPages;
                    setApplyToAllPages(nextAll);
                    commit((curr) =>
                      curr.map((s) =>
                        s.id === selectedItem.id
                          ? { ...s, applyToAllPages: nextAll }
                          : s
                      )
                    );
                  }}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition lg:min-h-8 lg:px-2.5 ${
                    selectedItem.applyToAllPages
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>All Pages</span>
                </button>

                <button
                  type="button"
                  aria-label="Delete placed signature"
                  data-testid="delete-placed-signature-btn"
                  onClick={deleteSelectedSignature}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-rose-50 px-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 lg:min-h-8 lg:min-w-8 dark:bg-rose-950/50 dark:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>

                <button
                  type="button"
                  aria-label="Done positioning signature"
                  data-testid="sig-done-btn"
                  onClick={() => setSelectedSigId(null)}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg bg-slate-900 px-2 text-xs font-semibold text-white hover:bg-slate-800 lg:hidden dark:bg-white dark:text-slate-900"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SignPdfStudio;
