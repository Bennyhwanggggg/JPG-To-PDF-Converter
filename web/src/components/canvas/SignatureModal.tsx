import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Eraser,
  ImagePlus,
  PenTool,
  Type,
} from 'lucide-react';
import {
  exportCroppedSignatureCanvasDataUrl,
  renderTypedSignatureDataUrl,
  type TypedSignatureStyle,
} from '../../lib/pdfEditAndSign';
import { clampDimensionsForWebKit } from './pdfCanvasRenderer';

export interface ActiveSignatureAsset {
  dataUrl: string;
  aspectRatio: number;
  sourceMode: 'draw' | 'type' | 'upload';
  inkColor: string;
}

export const SIGNATURE_INK_COLORS = [
  { id: 'black', label: 'Black ink', hex: '#0f172a' },
  { id: 'blue', label: 'Blue ink', hex: '#1d4ed8' },
  { id: 'crimson', label: 'Crimson ink', hex: '#be123c' },
] as const;

export const STROKE_WIDTH_PRESETS = [
  { id: 'fine', label: 'Fine', px: 2.4 },
  { id: 'medium', label: 'Medium', px: 3.8 },
  { id: 'bold', label: 'Bold', px: 5.6 },
] as const;

export interface SignatureModalProps {
  activeSignature: ActiveSignatureAsset | null;
  onSignatureChange: (sig: ActiveSignatureAsset | null) => void;
  onPlaceSignatureOnPage: (sig?: ActiveSignatureAsset) => void;
  onPlaceDateStampOnPage?: () => void;
  signerName: string;
  onSignerNameChange: (name: string) => void;
  dateText: string;
  onDateTextChange: (dateText: string) => void;
  includeCaption: boolean;
  onIncludeCaptionChange: (include: boolean) => void;
  applyToAllPages: boolean;
  onApplyToAllPagesChange: (applyAll: boolean) => void;
  pageCount: number;
}

function extractInitials(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return parts
    .slice(0, 3)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export const SignatureCreatorPanel: React.FC<SignatureModalProps> = ({
  activeSignature,
  onSignatureChange,
  onPlaceSignatureOnPage,
  onPlaceDateStampOnPage,
  signerName,
  onSignerNameChange,
  dateText,
  onDateTextChange,
  includeCaption,
  onIncludeCaptionChange,
  applyToAllPages,
  onApplyToAllPagesChange,
  pageCount,
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState<string>('#0f172a');
  const [strokePx, setStrokePx] = useState<number>(3.8);
  const [hasDrawnInk, setHasDrawnInk] = useState<boolean>(false);

  const [typedText, setTypedText] = useState<string>('');
  const [typedStyle, setTypedStyle] = useState<TypedSignatureStyle>('cursive');
  const [uploadedAsset, setUploadedAsset] = useState<ActiveSignatureAsset | null>(
    null
  );
  const [uploadName, setUploadName] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);

  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const activeStrokeRef = useRef<{
    pointerId: number;
    points: Array<{ x: number; y: number }>;
  } | null>(null);

  const syncDrawnCanvasToSignature = useCallback(
    (colorOverride?: string) => {
      const canvas = drawCanvasRef.current;
      if (!canvas) return;
      const exported = exportCroppedSignatureCanvasDataUrl(canvas, 10);
      if (exported) {
        setHasDrawnInk(true);
        onSignatureChange({
          dataUrl: exported.dataUrl,
          aspectRatio: exported.aspectRatio,
          sourceMode: 'draw',
          inkColor: colorOverride ?? inkColor,
        });
      } else {
        setHasDrawnInk(false);
        onSignatureChange(null);
      }
    },
    [inkColor, onSignatureChange]
  );

  const clearDrawCanvas = useCallback(() => {
    const canvas = drawCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    activeStrokeRef.current = null;
    setHasDrawnInk(false);
    if (tab === 'draw') {
      onSignatureChange(null);
    }
  }, [onSignatureChange, tab]);

  useEffect(() => {
    if (tab !== 'type') return;
    if (!typedText.trim()) {
      onSignatureChange(null);
      return;
    }
    const rendered = renderTypedSignatureDataUrl(typedText, typedStyle, inkColor);
    if (rendered) {
      onSignatureChange({
        dataUrl: rendered.dataUrl,
        aspectRatio: rendered.aspectRatio,
        sourceMode: 'type',
        inkColor,
      });
    }
  }, [tab, typedText, typedStyle, inkColor, onSignatureChange]);

  const toCanvasBackingPoint = (
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number
  ): { x: number; y: number; scale: number } => {
    const rect = canvas.getBoundingClientRect();
    const safeW = Math.max(1, rect.width);
    const safeH = Math.max(1, rect.height);
    const scaleX = canvas.width / safeW;
    const scaleY = canvas.height / safeH;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
      scale: (scaleX + scaleY) / 2,
    };
  };

  const handleDrawPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }

    const pt = toCanvasBackingPoint(canvas, e.clientX, e.clientY);
    activeStrokeRef.current = {
      pointerId: e.pointerId,
      points: [{ x: pt.x, y: pt.y }],
    };

    const ctx = canvas.getContext('2d');
    if (ctx) {
      const r = Math.max(1.4, (strokePx * pt.scale) / 2);
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawnInk(true);
  };

  const handleDrawPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    const canvas = drawCanvasRef.current;
    if (!stroke || !canvas || stroke.pointerId !== e.pointerId) return;
    e.preventDefault();

    const pt = toCanvasBackingPoint(canvas, e.clientX, e.clientY);
    const pts = stroke.points;
    const prev = pts[pts.length - 1];
    if (Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.75) return;

    pts.push({ x: pt.x, y: pt.y });

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.strokeStyle = inkColor;
    ctx.lineWidth = Math.max(1.6, strokePx * pt.scale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    if (pts.length === 2) {
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
    } else {
      const p0 = pts[pts.length - 3];
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];
      const mid1X = (p0.x + p1.x) / 2;
      const mid1Y = (p0.y + p1.y) / 2;
      const mid2X = (p1.x + p2.x) / 2;
      const mid2Y = (p1.y + p2.y) / 2;
      ctx.moveTo(mid1X, mid1Y);
      ctx.quadraticCurveTo(p1.x, p1.y, mid2X, mid2Y);
    }
    ctx.stroke();
  };

  const finishDrawStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke || stroke.pointerId !== e.pointerId) return;
    const canvas = drawCanvasRef.current;
    if (canvas) {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    activeStrokeRef.current = null;
    syncDrawnCanvasToSignature();
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);

    try {
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Unsupported signature image'));
          el.src = objectUrl;
        });

        const naturalW = Math.max(1, img.naturalWidth || img.width || 320);
        const naturalH = Math.max(1, img.naturalHeight || img.height || 120);
        const scale = Math.min(1, 960 / Math.max(naturalW, naturalH));
        const clamped = clampDimensionsForWebKit(
          Math.max(1, Math.round(naturalW * scale)),
          Math.max(1, Math.round(naturalH * scale))
        );

        const off = document.createElement('canvas');
        off.width = clamped.width;
        off.height = clamped.height;
        const ctx = off.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.clearRect(0, 0, off.width, off.height);
        ctx.drawImage(img, 0, 0, off.width, off.height);

        const cropped = exportCroppedSignatureCanvasDataUrl(off, 6);
        const dataUrl = cropped?.dataUrl ?? off.toDataURL('image/png');
        const aspectRatio =
          cropped?.aspectRatio ?? clamped.width / Math.max(1, clamped.height);
        off.width = 0;
        off.height = 0;

        const asset: ActiveSignatureAsset = {
          dataUrl,
          aspectRatio,
          sourceMode: 'upload',
          inkColor,
        };
        setUploadName(file.name);
        setUploadedAsset(asset);
        onSignatureChange(asset);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Could not load signature image'
      );
    }
  };

  const handleTabSwitch = (nextTab: 'draw' | 'type' | 'upload') => {
    setTab(nextTab);
    if (nextTab === 'draw') {
      syncDrawnCanvasToSignature();
    } else if (nextTab === 'type') {
      if (typedText.trim()) {
        const rendered = renderTypedSignatureDataUrl(typedText, typedStyle, inkColor);
        onSignatureChange(
          rendered
            ? {
                dataUrl: rendered.dataUrl,
                aspectRatio: rendered.aspectRatio,
                sourceMode: 'type',
                inkColor,
              }
            : null
        );
      } else {
        onSignatureChange(null);
      }
    } else {
      onSignatureChange(uploadedAsset);
    }
  };

  const canPlaceSignature = Boolean(activeSignature?.dataUrl);

  return (
    <div
      className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      data-testid="signature-creator-panel"
    >
      <div
        className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
        role="tablist"
        aria-label="Signature input method"
      >
        {(
          [
            { id: 'draw', label: 'Draw', icon: PenTool, testId: 'sig-tab-draw' },
            { id: 'type', label: 'Type', icon: Type, testId: 'sig-tab-type' },
            { id: 'upload', label: 'Upload', icon: ImagePlus, testId: 'sig-tab-upload' },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={item.testId}
              onClick={() => handleTabSwitch(item.id)}
              className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition lg:min-h-9 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {tab !== 'upload' && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label="Ink color">
            {SIGNATURE_INK_COLORS.map((c) => {
              const selected = inkColor === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  title={c.label}
                  data-testid={`sig-color-${c.id}`}
                  onClick={() => setInkColor(c.hex)}
                  className={`flex min-h-11 min-w-11 items-center justify-center rounded-full border transition lg:h-7 lg:min-h-7 lg:w-7 lg:min-w-7 ${
                    selected
                      ? 'scale-105 border-indigo-600 ring-2 ring-indigo-500/25'
                      : 'border-slate-200 hover:border-slate-400 dark:border-slate-700'
                  }`}
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full lg:h-5 lg:w-5"
                    style={{ backgroundColor: c.hex }}
                  >
                    {selected && <Check className="h-3 w-3 text-white" />}
                  </span>
                </button>
              );
            })}
          </div>

          {tab === 'draw' && (
            <div className="flex flex-wrap items-center gap-1">
              {STROKE_WIDTH_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setStrokePx(preset.px)}
                  className={`min-h-11 min-w-11 rounded-lg px-2.5 text-[11px] font-semibold transition lg:min-h-7 lg:min-w-0 lg:px-2 ${
                    strokePx === preset.px
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                data-testid="sig-clear-canvas-btn"
                aria-label="Clear signature pad"
                title="Clear pad"
                onClick={clearDrawCanvas}
                disabled={!hasDrawnInk}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35 lg:min-h-7 lg:min-w-0 lg:px-2 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            </div>
          )}
        </div>
      )}

      <div
        className={
          tab === 'draw'
            ? 'relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-950/60'
            : 'hidden'
        }
      >
        <div className="pointer-events-none absolute inset-x-5 bottom-6 border-b border-dashed border-slate-300/90 dark:border-slate-700">
          <span className="absolute -top-4 left-0 text-[10px] font-medium text-slate-400">
            Sign here
          </span>
        </div>

        <canvas
          ref={drawCanvasRef}
          width={720}
          height={210}
          data-testid="signature-draw-pad"
          aria-label="Draw your signature"
          onPointerDown={handleDrawPointerDown}
          onPointerMove={handleDrawPointerMove}
          onPointerUp={finishDrawStroke}
          onPointerCancel={finishDrawStroke}
          style={{
            touchAction: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
            WebkitTouchCallout: 'none',
          }}
          className="relative z-10 block h-32 w-full cursor-crosshair bg-transparent sm:h-36"
        />
      </div>

      {tab === 'type' && (
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <label htmlFor="sig-type-input" className="sr-only">
              Type your signature or initials
            </label>
            <input
              id="sig-type-input"
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Full name or initials"
              data-testid="input-typed-signature"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none lg:min-h-10 lg:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="button"
              onClick={() =>
                setTypedText((curr) =>
                  extractInitials(curr || signerName || 'Alex Morgan')
                )
              }
              title="Convert to Initials"
              className="min-h-11 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 lg:min-h-10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Initials
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'cursive', label: 'Script', sampleClass: 'italic font-serif' },
                { id: 'serif', label: 'Classic', sampleClass: 'font-serif font-bold' },
                { id: 'sans', label: 'Modern', sampleClass: 'font-sans font-semibold' },
                { id: 'mono', label: 'Stamp', sampleClass: 'font-mono font-semibold' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTypedStyle(opt.id)}
                className={`min-h-11 rounded-xl border px-2.5 py-1.5 text-left transition lg:min-h-10 ${
                  typedStyle === opt.id
                    ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                <div className="text-[10px] font-medium text-slate-400">
                  {opt.label}
                </div>
                <div className={`truncate text-sm ${opt.sampleClass}`}>
                  {typedText.trim() || 'Alex Morgan'}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'upload' && (
        <div className="space-y-2">
          <input
            ref={uploadInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif,image/bmp"
            onChange={handleUploadFile}
            data-testid="sig-upload-input"
            className="hidden"
          />
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="flex min-h-24 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-3 text-center transition hover:border-indigo-500 hover:bg-indigo-50/30 dark:border-slate-700 dark:bg-slate-950/60"
          >
            <ImagePlus className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {uploadName ? uploadName : 'Upload Signature Image'}
            </span>
          </button>
          {uploadError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {uploadError}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!canPlaceSignature}
          data-testid="place-signature-on-page-btn"
          onClick={() => {
            if (activeSignature) {
              onPlaceSignatureOnPage(activeSignature);
            }
          }}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-35 lg:min-h-10 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
        >
          <span>Place on Page</span>
        </button>

        {onPlaceDateStampOnPage && (
          <button
            type="button"
            data-testid="place-date-stamp-btn"
            onClick={onPlaceDateStampOnPage}
            title="Stamp date onto page"
            className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 lg:min-h-10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" />
            <span>Date</span>
          </button>
        )}
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 lg:min-h-7 dark:text-slate-300">
          <input
            type="checkbox"
            checked={includeCaption}
            onChange={(e) => onIncludeCaptionChange(e.target.checked)}
            data-testid="sig-include-caption-checkbox"
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          <span>Add name &amp; date caption</span>
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            aria-label="Signer Name"
            type="text"
            value={signerName}
            onChange={(e) => onSignerNameChange(e.target.value)}
            placeholder="Name (optional)"
            data-testid="input-signer-name"
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-base text-slate-900 placeholder:text-slate-400 lg:min-h-9 lg:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <input
            aria-label="Signature Date"
            type="text"
            value={dateText}
            onChange={(e) => onDateTextChange(e.target.value)}
            placeholder="YYYY-MM-DD"
            data-testid="input-signer-date"
            className="min-h-11 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-base text-slate-900 placeholder:text-slate-400 lg:min-h-9 lg:text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 lg:min-h-7 dark:text-slate-300">
          <input
            type="checkbox"
            checked={applyToAllPages}
            onChange={(e) => onApplyToAllPagesChange(e.target.checked)}
            data-testid="checkbox-sign-all-pages"
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          <span>Sign all {pageCount} pages</span>
        </label>
      </div>
    </div>
  );
};

export default SignatureCreatorPanel;
