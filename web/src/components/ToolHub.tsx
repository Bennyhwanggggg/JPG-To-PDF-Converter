import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Code2,
  Combine,
  Crop,
  Download,
  Edit3,
  EyeOff,
  FileImage,
  GitCompare,
  Hash,
  Image,
  LayoutGrid,
  Lock,
  Minimize2,
  PenTool,
  RotateCw,
  Scissors,
  Search,
  Sparkles,
  Stamp,
  Unlock,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  OPENPDF_HOME_SEO,
  OPENPDF_TOOLS,
  buildToolPath,
  type OpenPdfToolCategory,
  type OpenPdfToolSlug,
} from '../lib/openpdfCatalog';

interface ToolHubProps {
  baseUrl: string;
  isImporting: boolean;
  isStandalone?: boolean;
  isOnline?: boolean;
  offlineReady?: boolean;
  onSelectTool: (slug: OpenPdfToolSlug) => void;
  onOpenFilePicker: () => void;
  onLoadSampleFiles: () => void;
  onInstallApp?: () => void;
}

const SUPPORTED_PILLS = [
  'PDF',
  'JPG',
  'PNG',
  'WebP',
  'TIFF',
  'SVG',
  'AVIF',
  'GIF',
  'BMP',
  'ICO',
  'HEIC*',
];

const CATEGORY_PILLS: ReadonlyArray<{ id: 'all' | OpenPdfToolCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'organize', label: 'Organize' },
  { id: 'convert', label: 'Convert' },
  { id: 'edit-sign', label: 'Edit & Sign' },
  { id: 'optimize-security', label: 'Optimize & Security' },
];

const CATEGORY_LABELS: Record<OpenPdfToolCategory, string> = {
  organize: 'Organize',
  convert: 'Convert',
  'edit-sign': 'Edit & Sign',
  'optimize-security': 'Optimize & Security',
};

function renderToolIcon(slug: OpenPdfToolSlug, className = 'h-5 w-5') {
  switch (slug) {
    case 'merge-pdf':
      return <Combine className={className} aria-hidden="true" />;
    case 'split-pdf':
      return <Scissors className={className} aria-hidden="true" />;
    case 'organise-pdf':
      return <LayoutGrid className={className} aria-hidden="true" />;
    case 'jpg-to-pdf':
      return <Image className={className} aria-hidden="true" />;
    case 'pdf-to-jpg':
      return <FileImage className={className} aria-hidden="true" />;
    case 'compress-pdf':
      return <Minimize2 className={className} aria-hidden="true" />;
    case 'unlock-pdf':
      return <Unlock className={className} aria-hidden="true" />;
    case 'pdf-scanner':
      return <Camera className={className} aria-hidden="true" />;
    case 'edit-pdf':
      return <Edit3 className={className} aria-hidden="true" />;
    case 'sign-pdf':
      return <PenTool className={className} aria-hidden="true" />;
    case 'page-numbers':
      return <Hash className={className} aria-hidden="true" />;
    case 'watermark-pdf':
      return <Stamp className={className} aria-hidden="true" />;
    case 'crop-pdf':
      return <Crop className={className} aria-hidden="true" />;
    case 'rotate-pdf':
      return <RotateCw className={className} aria-hidden="true" />;
    case 'html-to-pdf':
      return <Code2 className={className} aria-hidden="true" />;
    case 'redact-pdf':
      return <EyeOff className={className} aria-hidden="true" />;
    case 'compare-pdf':
      return <GitCompare className={className} aria-hidden="true" />;
  }
}

export const ToolHub: React.FC<ToolHubProps> = ({
  baseUrl,
  isImporting,
  isStandalone = false,
  isOnline = true,
  offlineReady = false,
  onSelectTool,
  onOpenFilePicker,
  onLoadSampleFiles,
  onInstallApp,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | OpenPdfToolCategory>('all');

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    return OPENPDF_TOOLS.filter((tool) => {
      if (category !== 'all' && tool.category !== category) return false;
      if (!q) return true;
      return (
        tool.name.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        tool.keywords.some((kw) => kw.includes(q))
      );
    });
  }, [category, query]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-8 sm:space-y-8">
      {/* Hero Universal Dropzone */}
      <section
        aria-labelledby="hub-hero-heading"
        data-testid="empty-dropzone"
        className="relative overflow-hidden rounded-3xl border-2 border-dashed border-slate-300/90 bg-white p-4 text-center shadow-xs transition-colors hover:border-rose-400 dark:border-slate-700/90 dark:bg-slate-900 sm:p-8"
      >
        <div className="mx-auto flex max-w-3xl flex-col items-center">
          <div className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5">
            <div
              data-testid="privacy-badge"
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300 sm:text-xs"
            >
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">100% Client-Side • Files Never Leave Your Browser</span>
            </div>

            {offlineReady && isOnline && (
              <div
                data-testid="hub-offline-ready-badge"
                className="inline-flex items-center gap-1 rounded-full bg-indigo-500/10 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300 sm:text-xs"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Offline Ready</span>
              </div>
            )}

            {!isOnline && (
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 sm:text-xs">
                <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Working Offline</span>
              </div>
            )}
          </div>

          <h1
            id="hub-hero-heading"
            data-testid="hero-tool-heading"
            className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-3xl lg:text-4xl"
          >
            Every PDF Tool You Need — 100% Free &amp; Private in Your Browser
          </h1>
          <p className="mt-2 max-w-2xl text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300 sm:text-sm">
            100% Free Forever • No Limits • No Sign-Up • No Ads • 100% Client-Side (Files Never
            Leave Your Browser)
          </p>

          <div className="mt-4 flex w-full flex-col items-stretch justify-center gap-2 sm:mt-5 sm:w-auto sm:flex-row sm:items-center sm:gap-2.5">
            <button
              type="button"
              data-testid="choose-files-cta"
              disabled={isImporting}
              onClick={onOpenFilePicker}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-rose-600 px-6 py-3 text-base font-bold text-white shadow-sm shadow-rose-600/20 transition hover:bg-rose-700 active:scale-[0.99] disabled:opacity-60 sm:text-sm"
            >
              <Upload className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{isImporting ? 'Importing Files…' : 'Choose Files'}</span>
            </button>

            <button
              type="button"
              data-testid="load-sample-cta"
              disabled={isImporting}
              onClick={onLoadSampleFiles}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-base font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 sm:text-sm"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              <span>Try with Sample Files</span>
            </button>

            {!isStandalone && onInstallApp && (
              <button
                type="button"
                data-testid="hub-install-app-cta"
                onClick={onInstallApp}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-base font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300 sm:text-sm"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Install Offline App</span>
              </button>
            )}
          </div>

          <div
            aria-label="Supported file formats"
            className="mt-4 flex flex-wrap items-center justify-center gap-1.5"
          >
            {SUPPORTED_PILLS.map((fmt) => (
              <span
                key={fmt}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                {fmt}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Search + Category Pills + 17 Tool Cards */}
      <section aria-labelledby="all-tools-heading" className="space-y-3.5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2
            id="all-tools-heading"
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-xl"
          >
            All 17 Free Client-Side PDF Tools
          </h2>

          <div className="relative w-full md:max-w-sm">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="hub-tool-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 17 free tools: compress, sign, redact, scan..."
              aria-label="Search 17 free OpenPDF tools"
              className="min-h-[44px] w-full rounded-2xl border border-slate-200 bg-white py-2 pr-9 pl-10 text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 focus:outline-none lg:text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div role="tablist" aria-label="Filter tools by category" className="flex flex-wrap gap-1.5 sm:gap-2">
          {CATEGORY_PILLS.map((pill) => {
            const active = category === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`category-pill-${pill.id}`}
                onClick={() => setCategory(pill.id)}
                className={`inline-flex min-h-[44px] items-center rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs dark:bg-white dark:text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        <nav aria-label="All OpenPDF Tools">
          <div
            data-testid="hub-tools-grid"
            className="grid grid-cols-2 gap-2.5 sm:gap-3.5 md:grid-cols-3 lg:grid-cols-4"
          >
            {filteredTools.map((tool) => (
              <a
                key={tool.slug}
                href={buildToolPath(tool.slug, baseUrl)}
                data-testid={`tool-card-${tool.slug}`}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onSelectTool(tool.slug);
                  }
                }}
                style={{ borderTopColor: tool.accent }}
                className="group flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/90 border-t-4 bg-white p-3 text-left transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:outline-none sm:p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      style={{ backgroundColor: `${tool.accent}18`, color: tool.accent }}
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                    >
                      {renderToolIcon(tool.slug)}
                    </span>
                    <span className="hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:inline-block dark:bg-slate-800 dark:text-slate-300">
                      {CATEGORY_LABELS[tool.category]}
                    </span>
                  </div>

                  <h3 className="mt-2.5 text-xs font-extrabold text-slate-900 group-hover:text-rose-600 sm:text-sm dark:text-white dark:group-hover:text-rose-400">
                    {tool.name}
                  </h3>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-snug text-slate-600 sm:text-xs dark:text-slate-400">
                    {tool.description}
                  </p>
                </div>
              </a>
            ))}
          </div>
        </nav>
      </section>

      <section
        aria-labelledby="how-it-works-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-7"
      >
        <h2
          id="how-it-works-heading"
          className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl"
        >
          How OpenPDF Works 100% Privately
        </h2>
        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
          {[
            {
              title: '1. Choose a Tool or Drop Files',
              body: 'Open any of the 17 dedicated tools or drop PDFs and images onto the workspace — files stay in browser RAM.',
            },
            {
              title: '2. Edit, Sign, Redact or Compress Locally',
              body: 'Powered by pdf-lib, bundled PDF.js Web Workers, and HTML5 Canvas — zero cloud uploads, queues, or task caps.',
            },
            {
              title: '3. Download or Share Instantly',
              body: 'Save directly to disk or open the native iOS/macOS Share Sheet ("Save to Files" & AirDrop) with zero watermarks.',
            },
          ].map((item) => (
            <li
              key={item.title}
              className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="hub-faq-heading"
        className="rounded-3xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-7"
      >
        <h2
          id="hub-faq-heading"
          className="text-lg font-extrabold text-slate-900 dark:text-white sm:text-xl"
        >
          Frequently Asked Questions
        </h2>
        <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
          {OPENPDF_HOME_SEO.faqs.map((faq) => (
            <details key={faq.question} className="group py-3">
              <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 text-sm font-bold text-slate-900 dark:text-white">
                <span>{faq.question}</span>
                <span className="shrink-0 text-rose-600 transition group-open:rotate-45 dark:text-rose-400">
                  +
                </span>
              </summary>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
};
