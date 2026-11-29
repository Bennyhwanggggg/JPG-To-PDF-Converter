import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSignature,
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
  openPdfJsDocument,
  renderPdfPageOntoCanvas,
} from './pdfCanvasRenderer';

export interface PlacedSignatureItem extends PdfSignaturePlacement {
  id: string;
  aspectRatio: number;
  isStarterDefault?: boolean;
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
  return Math.max(min, Math.min(max, val));
}

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function createStarterSignaturePlacement(): PlacedSignatureItem | null {
  const starter = renderTypedSignatureDataUrl('Alex Rivera', 'cursive', '#0f172a');
  if (!starter) return null;
  return {
    id: nextSigId(),
    pageIndex: 0,
    applyToAllPages: false,
    x: 0.56,
    y: 0.76,
    width: 0.28,
    height: 0.085,
    dataUrl: starter.dataUrl,
    pngBytes: starter.pngBytes,
    aspectRatio: starter.aspectRatio,
    includeCaption: false,
    isStarterDefault: true,
  };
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
  const [toastMessage, setToastMessage] = useState<string | null>(null);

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
  } = useUndoRedoHistory<PlacedSignatureItem[]>(() => {
    const starter = createStarterSignaturePlacement();
    return starter ? [starter] : [];
  });

  const pageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageStageRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(toastTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      toastTimerRef.current = window.setTimeout(() => {
        setToastMessage(null);
      }, 3200);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    onSignaturesChange(placedSignatures, activeSignature);
  }, [placedSignatures, activeSignature, onSignaturesChange]);

  useEffect(() => {
    let cancelled = false;
    let openedDoc: PDFDocumentProxy | null = null;

    const starter = createStarterSignaturePlacement();
    reset(starter ? [starter] : []);
    setSelectedSigId(null);
    setCurrentPage(0);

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

  useEffect(() => {
    let cancelled = false;
    const canvas = pageCanvasRef.current;
    if (!pdfDoc || !canvas) return;

    const desiredWidth = Math.max(
      640,
      Math.round(pageStageRef.current?.clientWidth || 780)
    );

    renderPdfPageOntoCanvas(pdfDoc, currentPage, canvas, desiredWidth)
      .then((metrics) => {
        if (!cancelled) {
          setPageSizePt({
            width: metrics.pageWidthPt,
            height: metrics.pageHeightPt,
          });
        }
      })
      .catch(() => {
        // ignore cancelled render
      });

    return () => {
      cancelled = true;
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

  const handleSignatureAssetChange = useCallback(
    (nextSig: ActiveSignatureAsset | null) => {
      setActiveSignature(nextSig);
      if (nextSig) {
        // Automatically replace untouched starter signature in-place when user draws/types/uploads!
        setPresentLive((curr) => {
          if (curr.length === 1 && curr[0].isStarterDefault) {
            const width = curr[0].width;
            const height = computeNormalizedHeight(width, nextSig.aspectRatio);
            return [
              {
                ...curr[0],
                dataUrl: nextSig.dataUrl,
                aspectRatio: nextSig.aspectRatio,
                height,
              },
            ];
          }
          return curr;
        });
      }
    },
    [computeNormalizedHeight, setPresentLive]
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

      const existing = placedSignaturesRef.current;
      // Replace untouched starter placeholder when user explicitly places their first custom signature
      if (existing.length === 1 && existing[0].isStarterDefault) {
        const replacedId = existing[0].id;
        commit([
          {
            id: replacedId,
            pageIndex: currentPage,
            applyToAllPages,
            x,
            y,
            width,
            height,
            dataUrl: asset.dataUrl,
            aspectRatio: asset.aspectRatio,
            signerName: signerName.trim() || undefined,
            dateText: dateText.trim() || undefined,
            includeCaption,
            isStarterDefault: false,
          },
        ]);
        setSelectedSigId(replacedId);
      } else {
        const id = nextSigId();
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
          dateText: dateText.trim() || undefined,
          includeCaption,
        };
        commit((prev) => [...prev, newPlacement]);
        setSelectedSigId(id);
      }

      showToast(
        `Signature placed on Page ${currentPage + 1} — drag to move or resize`
      );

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
      placedSignaturesRef,
      showToast,
    ]
  );

  const handlePlaceCenteredFromButton = useCallback(
    (sigOverride?: ActiveSignatureAsset) => {
      const asset = sigOverride ?? activeSignature;
      if (!asset) return;
      const nonStarterCount = placedSignaturesRef.current.filter(
        (s) => !s.isStarterDefault && (s.pageIndex === currentPage || s.applyToAllPages)
      ).length;
      const offset = (nonStarterCount % 4) * 0.03;
      placeSignatureAt(asset, 0.56 + offset, 0.72 + offset, {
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
    const id = nextSigId();
    const width = 0.2;
    const height = computeNormalizedHeight(width, rendered.aspectRatio);
    commit((prev) => [
      ...prev,
      {
        id,
        pageIndex: currentPage,
        applyToAllPages: false,
        x: 0.68,
        y: 0.82,
        width,
        height,
        dataUrl: rendered.dataUrl,
        aspectRatio: rendered.aspectRatio,
        includeCaption: false,
      },
    ]);
    setSelectedSigId(id);
    showToast(`Date stamp placed on Page ${currentPage + 1}`);
  }, [computeNormalizedHeight, commit, currentPage, dateText, showToast]);

  const deleteSelectedSignature = useCallback(() => {
    if (!selectedSigId) return;
    const idToRemove = selectedSigId;
    commit((prev) => prev.filter((item) => item.id !== idToRemove));
    setSelectedSigId(null);
    showToast('Signature removed (Undo available)');
  }, [selectedSigId, commit, showToast]);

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

    if (activeSignature && !selectedSigId) {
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
      // ignore synthetic events
    }
    setSelectedSigId(item.id);
    dragGestureRef.current = {
      pointerId: e.pointerId,
      sigId: item.id,
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origItem: { ...item, isStarterDefault: false },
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
            isStarterDefault: false,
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
          isStarterDefault: false,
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
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start">
      <div ref={controlsContainerRef} className="min-w-0 space-y-3">
        <SignatureCreatorPanel
          activeSignature={activeSignature}
          onSignatureChange={handleSignatureAssetChange}
          onPlaceSignatureOnPage={handlePlaceCenteredFromButton}
          onPlaceDateStampOnPage={handlePlaceDateStamp}
          signerName={signerName}
          onSignerNameChange={(val) => {
            setSignerName(val);
            setPresentLive((curr) =>
              curr.map((s) =>
                s.id === selectedSigId || (curr.length === 1 && s.isStarterDefault)
                  ? {
                      ...s,
                      signerName: val.trim() || undefined,
                      includeCaption: Boolean(val.trim() || s.includeCaption),
                    }
                  : s
              )
            );
          }}
          dateText={dateText}
          onDateTextChange={(val) => {
            setDateText(val);
            setPresentLive((curr) =>
              curr.map((s) =>
                s.id === selectedSigId || (curr.length === 1 && s.isStarterDefault)
                  ? { ...s, dateText: val.trim() || undefined }
                  : s
              )
            );
          }}
          includeCaption={includeCaption}
          onIncludeCaptionChange={(checked) => {
            setIncludeCaption(checked);
            commit((curr) =>
              curr.map((s) =>
                s.id === selectedSigId || curr.length === 1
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
          }}
          applyToAllPages={applyToAllPages}
          onApplyToAllPagesChange={(checked) => {
            setApplyToAllPages(checked);
            commit((curr) =>
              curr.map((s) =>
                s.id === selectedSigId || curr.length === 1
                  ? { ...s, applyToAllPages: checked }
                  : s
              )
            );
          }}
          pageCount={pageCount}
        />

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs text-slate-600 shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
              <FileSignature className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <span data-testid="placed-signatures-count">
                {placedSignatures.length === 0
                  ? 'No signatures placed yet'
                  : `${placedSignatures.length} signature${placedSignatures.length === 1 ? '' : 's'} on document`}
              </span>
            </span>
            {placedSignatures.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  commit([]);
                  setSelectedSigId(null);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="min-w-0 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage <= 0}
              onClick={() => {
                setCurrentPage((p) => Math.max(0, p - 1));
                setSelectedSigId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span
              className="px-2 text-xs font-semibold text-slate-700 dark:text-slate-200 sm:text-sm"
              data-testid="sign-page-indicator"
            >
              Page {currentPage + 1} of {pageCount}
            </span>
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage >= pageCount - 1}
              onClick={() => {
                setCurrentPage((p) => Math.min(pageCount - 1, p + 1));
                setSelectedSigId(null);
              }}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Undo signature action"
              data-testid="sign-undo-btn"
              disabled={!canUndo}
              onClick={undo}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Redo signature action"
              data-testid="sign-redo-btn"
              disabled={!canRedo}
              onClick={redo}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            data-testid="sign-toast"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{toastMessage}</span>
          </div>
        )}

        <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-100/80 p-2 sm:p-4 dark:border-slate-800 dark:bg-slate-950/70">
          <div
            ref={pageStageRef}
            data-testid="visual-page-stage"
            onPointerDown={handleStagePointerDown}
            onPointerUp={handleStagePointerUp}
            className={`relative w-full max-w-[780px] select-none rounded-lg bg-white shadow-md ring-1 ring-slate-900/10 ${
              activeSignature ? 'cursor-copy' : 'cursor-default'
            }`}
          >
            <canvas
              ref={pageCanvasRef}
              data-testid="sign-pdf-page-canvas"
              className="block h-auto w-full rounded-lg"
            />

            {visiblePageSignatures.map((sig, idx) => {
              const isSelected = sig.id === selectedSigId;
              const captionPreview =
                sig.includeCaption !== false && (sig.signerName || sig.dateText)
                  ? [
                      sig.signerName ? `Signed by ${sig.signerName}` : '',
                      sig.dateText || '',
                    ]
                      .filter(Boolean)
                      .join(' • ')
                  : '';

              return (
                <div
                  key={sig.id}
                  data-placed-sig-root="true"
                  data-placed-signature="true"
                  data-testid={
                    idx === 0 ? 'signature-placement-box' : 'placed-signature-item'
                  }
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
                      ? 'rounded border-2 border-blue-600 bg-blue-500/5 shadow-sm ring-2 ring-blue-500/20'
                      : 'rounded border border-dashed border-blue-500/60 hover:border-blue-600 hover:bg-blue-500/5'
                  }`}
                >
                  <img
                    src={sig.dataUrl}
                    alt="Placed signature"
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain select-none"
                  />

                  {sig.applyToAllPages && (
                    <span className="pointer-events-none absolute -top-5 right-0 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow">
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
                        className="pointer-events-none absolute -left-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white shadow"
                      >
                        <Move className="h-3 w-3" />
                      </span>

                      {(
                        [
                          {
                            mode: 'resize-nw',
                            pos: '-left-3 -top-3 cursor-nwse-resize',
                          },
                          {
                            mode: 'resize-ne',
                            pos: '-right-3 -top-3 cursor-nesw-resize',
                          },
                          {
                            mode: 'resize-sw',
                            pos: '-bottom-3 -left-3 cursor-nesw-resize',
                          },
                          {
                            mode: 'resize-se',
                            pos: '-bottom-3 -right-3 cursor-nwse-resize',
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
                          className={`absolute z-30 flex h-6 w-6 items-center justify-center ${h.pos}`}
                        >
                          <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-blue-600 shadow" />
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
                className="absolute z-40 flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg backdrop-blur dark:border-slate-700 dark:bg-slate-900/95"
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
                  className={`min-h-9 rounded-lg px-2.5 text-xs font-semibold transition ${
                    selectedItem.includeCaption !== false &&
                    Boolean(selectedItem.signerName || selectedItem.dateText)
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Name &amp; Date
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
                    showToast(
                      !nextAll
                        ? 'Scoped to current page only'
                        : `Applied signature across all ${pageCount} pages`
                    );
                  }}
                  className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition ${
                    selectedItem.applyToAllPages
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>
                    {selectedItem.applyToAllPages
                      ? 'All Pages ✓'
                      : 'Duplicate to All Pages'}
                  </span>
                </button>

                <button
                  type="button"
                  aria-label="Delete placed signature"
                  data-testid="delete-placed-signature-btn"
                  onClick={deleteSelectedSignature}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg bg-red-50 px-2 text-xs font-semibold text-red-600 hover:bg-red-100 dark:bg-red-950/50 dark:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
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
