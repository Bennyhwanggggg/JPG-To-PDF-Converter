import React from 'react';
import { parsePageRangeExpression } from '../lib/pageRanges';
import type {
  ExportDpi,
  ImageCompressionPreset,
  ImageExportOptions,
  ImageOutputFormat,
  MarginPreset,
  OrientationPreset,
  PageNumberPosition,
  PageNumberTemplate,
  PageSizePreset,
  PdfExportOptions,
  SplitExportOptions,
  SplitStrategy,
  StudioMode,
  WatermarkStyle,
} from '../types/studio';

interface InspectorControlsProps {
  mode: StudioMode;
  totalPages: number;
  selectedCount: number;
  pdfOptions: PdfExportOptions;
  imageOptions: ImageExportOptions;
  splitOptions: SplitExportOptions;
  onChangePdfOptions: (patch: Partial<PdfExportOptions>) => void;
  onChangeImageOptions: (patch: Partial<ImageExportOptions>) => void;
  onChangeSplitOptions: (patch: Partial<SplitExportOptions>) => void;
  idPrefix?: string;
}

const INPUT_CLASS =
  'w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-base lg:text-sm text-slate-900 shadow-2xs transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100';

const LABEL_CLASS =
  'block text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-slate-300 mb-1.5';

export const InspectorControls: React.FC<InspectorControlsProps> = ({
  mode,
  totalPages,
  selectedCount,
  pdfOptions,
  imageOptions,
  splitOptions,
  onChangePdfOptions,
  onChangeImageOptions,
  onChangeSplitOptions,
  idPrefix = 'inspector',
}) => {
  if (mode === 'pdf2img') {
    const rangeCheck = parsePageRangeExpression(imageOptions.pageRangeFilter, Math.max(1, totalPages), {
      allowEmptyAsAll: true,
    });

    return (
      <div className="space-y-4">
        <div>
          <label htmlFor={`${idPrefix}-img-name`} className={LABEL_CLASS}>
            Output Filename Prefix
          </label>
          <input
            id={`${idPrefix}-img-name`}
            data-testid={`${idPrefix}-output-name`}
            type="text"
            value={imageOptions.outputName}
            onChange={(e) => onChangeImageOptions({ outputName: e.target.value })}
            placeholder="exported-pages"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <span className={LABEL_CLASS}>Image Format</span>
          <div className="grid grid-cols-3 gap-2">
            {(['png', 'jpeg', 'webp'] as ImageOutputFormat[]).map((fmt) => {
              const active = imageOptions.format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  data-testid={`${idPrefix}-img-format-${fmt}`}
                  aria-pressed={active}
                  onClick={() => onChangeImageOptions({ format: fmt })}
                  className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold uppercase transition ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {fmt === 'jpeg' ? 'JPG' : fmt}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className={LABEL_CLASS}>Render Resolution (DPI)</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { dpi: 72, sub: 'Screen' },
                { dpi: 150, sub: 'Standard' },
                { dpi: 300, sub: 'Print HD' },
              ] as { dpi: ExportDpi; sub: string }[]
            ).map(({ dpi, sub }) => {
              const active = imageOptions.dpi === dpi;
              return (
                <button
                  key={dpi}
                  type="button"
                  data-testid={`${idPrefix}-dpi-${dpi}`}
                  aria-pressed={active}
                  onClick={() => onChangeImageOptions({ dpi })}
                  className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <span>{dpi} DPI</span>
                  <span className={`text-[10px] ${active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    {sub}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {imageOptions.format !== 'png' && (
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor={`${idPrefix}-img-quality`} className="text-xs font-semibold text-slate-600 uppercase dark:text-slate-300">
                Quality
              </label>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                {Math.round(imageOptions.jpegQuality * 100)}%
              </span>
            </div>
            <input
              id={`${idPrefix}-img-quality`}
              type="range"
              min={40}
              max={100}
              step={2}
              value={Math.round(imageOptions.jpegQuality * 100)}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChangeImageOptions({
                  jpegQuality: Number.isFinite(n) ? Math.max(0.4, Math.min(1, n / 100)) : 0.92,
                });
              }}
              className="h-6 w-full accent-blue-600"
            />
          </div>
        )}

        <div>
          <label htmlFor={`${idPrefix}-img-range`} className={LABEL_CLASS}>
            Page Selection (Optional)
          </label>
          <input
            id={`${idPrefix}-img-range`}
            data-testid={`${idPrefix}-img-range`}
            type="text"
            value={imageOptions.pageRangeFilter}
            onChange={(e) => onChangeImageOptions({ pageRangeFilter: e.target.value })}
            placeholder={`All pages (1-${Math.max(1, totalPages)}) or e.g. 1-3, 5`}
            className={INPUT_CLASS}
          />
          {!rangeCheck.valid && totalPages > 0 && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
              {rangeCheck.error}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'split') {
    const rangeCheck =
      splitOptions.strategy === 'custom-ranges'
        ? parsePageRangeExpression(splitOptions.rangeExpression, Math.max(1, totalPages), {
            allowEmptyAsAll: false,
          })
        : { valid: true };

    const strategies: { id: SplitStrategy; label: string; hint: string }[] = [
      {
        id: 'custom-ranges',
        label: 'Custom Page Ranges',
        hint: 'e.g. 1-3, 5 into one PDF or separate range files',
      },
      {
        id: 'extract-selected',
        label: `Selected Cards (${selectedCount})`,
        hint: 'Export pages checked in the workspace grid',
      },
      {
        id: 'every-n',
        label: 'Split Every N Pages',
        hint: 'Chunk into uniform multi-page PDF packets (ZIP)',
      },
      {
        id: 'burst',
        label: 'Burst All Pages',
        hint: 'Save every page as an individual PDF file (ZIP)',
      },
    ];

    return (
      <div className="space-y-4">
        <div>
          <label htmlFor={`${idPrefix}-split-name`} className={LABEL_CLASS}>
            Output Filename Prefix
          </label>
          <input
            id={`${idPrefix}-split-name`}
            data-testid={`${idPrefix}-output-name`}
            type="text"
            value={splitOptions.outputName}
            onChange={(e) => onChangeSplitOptions({ outputName: e.target.value })}
            placeholder="split-document"
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <span className={LABEL_CLASS}>Split Mode</span>
          <div className="space-y-2">
            {strategies.map((st) => {
              const active = splitOptions.strategy === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  data-testid={`${idPrefix}-split-strategy-${st.id}`}
                  aria-pressed={active}
                  onClick={() => onChangeSplitOptions({ strategy: st.id })}
                  className={`flex min-h-[48px] w-full flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition ${
                    active
                      ? 'border-blue-600 bg-blue-50/80 ring-1 ring-blue-600 dark:border-blue-400 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {st.label}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{st.hint}</span>
                </button>
              );
            })}
          </div>
        </div>

        {splitOptions.strategy === 'custom-ranges' && (
          <div className="space-y-2.5">
            <div>
              <label htmlFor={`${idPrefix}-split-range`} className={LABEL_CLASS}>
                Page Range Expression
              </label>
              <input
                id={`${idPrefix}-split-range`}
                data-testid={`${idPrefix}-split-range`}
                type="text"
                value={splitOptions.rangeExpression}
                onChange={(e) => onChangeSplitOptions({ rangeExpression: e.target.value })}
                placeholder="e.g. 1-2, 4"
                className={INPUT_CLASS}
              />
              {!rangeCheck.valid && totalPages > 0 && (
                <p
                  role="alert"
                  data-testid={`${idPrefix}-split-range-error`}
                  className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400"
                >
                  {rangeCheck.error}
                </p>
              )}
            </div>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200">
              <input
                type="checkbox"
                checked={splitOptions.mergeRangesIntoSinglePdf}
                onChange={(e) =>
                  onChangeSplitOptions({ mergeRangesIntoSinglePdf: e.target.checked })
                }
                className="h-4 w-4 rounded accent-blue-600"
              />
              <span>Merge extracted ranges into one PDF</span>
            </label>
          </div>
        )}

        {splitOptions.strategy === 'every-n' && (
          <div>
            <label htmlFor={`${idPrefix}-every-n`} className={LABEL_CLASS}>
              Pages Per Split PDF
            </label>
            <input
              id={`${idPrefix}-every-n`}
              type="number"
              min={1}
              max={Math.max(1, totalPages)}
              value={splitOptions.everyNPages}
              onChange={(e) => {
                const n = Number(e.target.value);
                onChangeSplitOptions({
                  everyNPages: Number.isFinite(n) ? Math.max(1, Math.min(10000, Math.trunc(n))) : 1,
                });
              }}
              className={INPUT_CLASS}
            />
          </div>
        )}
      </div>
    );
  }

  // `organize` & `img2pdf` modes
  const pdfRangeCheck = parsePageRangeExpression(
    pdfOptions.pageRangeFilter,
    Math.max(1, totalPages),
    { allowEmptyAsAll: true }
  );

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${idPrefix}-pdf-name`} className={LABEL_CLASS}>
          Output PDF Filename
        </label>
        <input
          id={`${idPrefix}-pdf-name`}
          data-testid={`${idPrefix}-output-name`}
          type="text"
          value={pdfOptions.outputName}
          onChange={(e) => onChangePdfOptions({ outputName: e.target.value })}
          placeholder="converted-document"
          className={INPUT_CLASS}
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-page-size`} className={LABEL_CLASS}>
            Page Size
          </label>
          <select
            id={`${idPrefix}-page-size`}
            data-testid={`${idPrefix}-page-size`}
            value={pdfOptions.pageSize}
            onChange={(e) =>
              onChangePdfOptions({ pageSize: e.target.value as PageSizePreset })
            }
            className={INPUT_CLASS}
          >
            <option value="a4">A4 (210×297mm)</option>
            <option value="letter">Letter (8.5×11in)</option>
            <option value="legal">Legal (8.5×14in)</option>
            <option value="fit">Fit Original</option>
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-orientation`} className={LABEL_CLASS}>
            Orientation
          </label>
          <select
            id={`${idPrefix}-orientation`}
            data-testid={`${idPrefix}-orientation`}
            value={pdfOptions.orientation}
            disabled={pdfOptions.pageSize === 'fit'}
            onChange={(e) =>
              onChangePdfOptions({ orientation: e.target.value as OrientationPreset })
            }
            className={`${INPUT_CLASS} disabled:opacity-50`}
          >
            <option value="auto">Auto-Fit</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
        </div>
      </div>

      <div>
        <span className={LABEL_CLASS}>Page Margin</span>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'none', label: 'None' },
              { id: 'small', label: '10mm' },
              { id: 'medium', label: '20mm' },
              { id: 'large', label: '30mm' },
            ] as { id: MarginPreset; label: string }[]
          ).map((m) => {
            const active = pdfOptions.marginPreset === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`${idPrefix}-margin-${m.id}`}
                aria-pressed={active}
                onClick={() => onChangePdfOptions({ marginPreset: m.id })}
                className={`min-h-[44px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor={`${idPrefix}-compression`} className={LABEL_CLASS}>
            Image Quality
          </label>
          <select
            id={`${idPrefix}-compression`}
            value={pdfOptions.compression}
            onChange={(e) =>
              onChangePdfOptions({
                compression: e.target.value as ImageCompressionPreset,
              })
            }
            className={INPUT_CLASS}
          >
            <option value="balanced">Balanced (90%)</option>
            <option value="lossless">Lossless Max</option>
            <option value="compact">Compact Mail</option>
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-bg-color`} className={LABEL_CLASS}>
            Alpha / Margin Fill
          </label>
          <div className="flex items-center gap-1.5">
            {(['#ffffff', '#f8fafc', '#000000'] as const).map((swatch) => (
              <button
                key={swatch}
                type="button"
                aria-label={`Set background fill to ${swatch}`}
                onClick={() => onChangePdfOptions({ backgroundColor: swatch })}
                style={{ backgroundColor: swatch }}
                className={`h-11 w-11 shrink-0 rounded-xl border transition ${
                  pdfOptions.backgroundColor.toLowerCase() === swatch
                    ? 'ring-2 ring-blue-600 border-blue-600'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Page Numbers & Watermark */}
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-2 lg:min-h-[40px]">
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Stamp Page Numbers
          </span>
          <input
            type="checkbox"
            data-testid={`${idPrefix}-page-numbers-toggle`}
            checked={pdfOptions.pageNumbersEnabled}
            onChange={(e) => onChangePdfOptions({ pageNumbersEnabled: e.target.checked })}
            className="h-5 w-5 rounded accent-blue-600"
          />
        </label>

        {pdfOptions.pageNumbersEnabled && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <select
              aria-label="Page number template"
              value={pdfOptions.pageNumberTemplate}
              onChange={(e) =>
                onChangePdfOptions({
                  pageNumberTemplate: e.target.value as PageNumberTemplate,
                })
              }
              className={INPUT_CLASS}
            >
              <option value="Page {n} of {total}">Page 1 of N</option>
              <option value="{n} / {total}">1 / N</option>
              <option value="Page {n}">Page 1</option>
              <option value="{n}">1</option>
            </select>

            <select
              aria-label="Page number position"
              value={pdfOptions.pageNumberPosition}
              onChange={(e) =>
                onChangePdfOptions({
                  pageNumberPosition: e.target.value as PageNumberPosition,
                })
              }
              className={INPUT_CLASS}
            >
              <option value="bottom-center">Bottom Center</option>
              <option value="bottom-right">Bottom Right</option>
              <option value="bottom-left">Bottom Left</option>
              <option value="top-right">Top Right</option>
              <option value="top-center">Top Center</option>
            </select>
          </div>
        )}

        <div className="border-t border-slate-200/80 pt-3 dark:border-slate-700/70">
          <label htmlFor={`${idPrefix}-watermark`} className={LABEL_CLASS}>
            Watermark Text (Optional)
          </label>
          <input
            id={`${idPrefix}-watermark`}
            data-testid={`${idPrefix}-watermark-input`}
            type="text"
            value={pdfOptions.watermarkText}
            onChange={(e) => onChangePdfOptions({ watermarkText: e.target.value })}
            placeholder="e.g. CONFIDENTIAL or DRAFT"
            className={INPUT_CLASS}
          />

          {pdfOptions.watermarkText.trim().length > 0 && (
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <select
                aria-label="Watermark placement"
                value={pdfOptions.watermarkStyle}
                onChange={(e) =>
                  onChangePdfOptions({ watermarkStyle: e.target.value as WatermarkStyle })
                }
                className={INPUT_CLASS}
              >
                <option value="diagonal">Diagonal 45°</option>
                <option value="center">Horizontal</option>
              </select>

              <div className="flex flex-col justify-center px-1">
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Opacity: {Math.round(pdfOptions.watermarkOpacity * 100)}%
                </span>
                <input
                  aria-label="Watermark opacity"
                  type="range"
                  min={8}
                  max={75}
                  value={Math.round(pdfOptions.watermarkOpacity * 100)}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    onChangePdfOptions({
                      watermarkOpacity: Number.isFinite(n)
                        ? Math.max(0.08, Math.min(0.75, n / 100))
                        : 0.22,
                    });
                  }}
                  className="h-5 w-full accent-blue-600"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Optional Range Filter & Metadata */}
      <details className="group rounded-2xl border border-slate-200/80 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-xs font-semibold tracking-wide text-slate-600 uppercase lg:min-h-[36px] dark:text-slate-300">
          <span>Advanced Filter &amp; PDF Metadata</span>
          <span className="text-slate-400 transition group-open:rotate-180">▾</span>
        </summary>
        <div className="mt-3 space-y-3 pb-1">
          <div>
            <label htmlFor={`${idPrefix}-pdf-range`} className={LABEL_CLASS}>
              Page Subset Filter
            </label>
            <input
              id={`${idPrefix}-pdf-range`}
              type="text"
              value={pdfOptions.pageRangeFilter}
              onChange={(e) => onChangePdfOptions({ pageRangeFilter: e.target.value })}
              placeholder="Leave blank for all pages, or e.g. 1-3, 5"
              className={INPUT_CLASS}
            />
            {!pdfRangeCheck.valid && totalPages > 0 && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                {pdfRangeCheck.error}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor={`${idPrefix}-meta-title`} className={LABEL_CLASS}>
                PDF Title
              </label>
              <input
                id={`${idPrefix}-meta-title`}
                type="text"
                value={pdfOptions.metadataTitle}
                onChange={(e) => onChangePdfOptions({ metadataTitle: e.target.value })}
                placeholder="Document title"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor={`${idPrefix}-meta-author`} className={LABEL_CLASS}>
                PDF Author
              </label>
              <input
                id={`${idPrefix}-meta-author`}
                type="text"
                value={pdfOptions.metadataAuthor}
                onChange={(e) => onChangePdfOptions({ metadataAuthor: e.target.value })}
                placeholder="Author"
                className={INPUT_CLASS}
              />
            </div>
          </div>
        </div>
      </details>
    </div>
  );
};
