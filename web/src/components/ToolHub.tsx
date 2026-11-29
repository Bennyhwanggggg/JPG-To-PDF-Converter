import React from 'react';
import {
  CheckCircle2,
  Download,
  FileImage,
  FileOutput,
  Layers,
  Lock,
  Scissors,
  Sparkles,
  Upload,
  WifiOff,
  Zap,
} from 'lucide-react';
import {
  OPENPDF_TOOLS,
  buildToolPath,
  type OpenPdfToolMeta,
  type OpenPdfToolSlug,
} from '../lib/openpdfCatalog';
import type { StudioMode } from '../types/studio';

interface ToolCardSpec {
  mode: StudioMode;
  title: string;
  description: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
  topAccent: string;
  activeRing: string;
}

export const TOOL_CARDS: readonly ToolCardSpec[] = [
  {
    mode: 'organize',
    title: 'Organize & Merge',
    description: 'Combine PDFs & images, drag to reorder, rotate, and stamp page numbers.',
    badge: 'Most Popular',
    icon: Layers,
    iconBg: 'bg-indigo-500/12 dark:bg-indigo-400/15',
    iconColor: 'text-indigo-600 dark:text-indigo-300',
    topAccent: 'border-t-4 border-t-indigo-500',
    activeRing: 'ring-2 ring-indigo-500/80 border-indigo-500/60',
  },
  {
    mode: 'img2pdf',
    title: 'Images to PDF',
    description: 'Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF & ICO into clean PDFs.',
    badge: '9+ Formats',
    icon: FileOutput,
    iconBg: 'bg-rose-500/12 dark:bg-rose-400/15',
    iconColor: 'text-rose-600 dark:text-rose-300',
    topAccent: 'border-t-4 border-t-rose-500',
    activeRing: 'ring-2 ring-rose-500/80 border-rose-500/60',
  },
  {
    mode: 'pdf2img',
    title: 'PDF to Images',
    description: 'Render crisp 72–300 DPI PNG, JPG, or WebP images or bundled ZIP archives.',
    badge: 'Up to 300 DPI',
    icon: FileImage,
    iconBg: 'bg-amber-500/12 dark:bg-amber-400/15',
    iconColor: 'text-amber-600 dark:text-amber-300',
    topAccent: 'border-t-4 border-t-amber-500',
    activeRing: 'ring-2 ring-amber-500/80 border-amber-500/60',
  },
  {
    mode: 'split',
    title: 'Split & Extract',
    description: 'Extract custom page ranges (1-3, 5) or burst PDFs into individual files.',
    badge: 'Precision Ranges',
    icon: Scissors,
    iconBg: 'bg-emerald-500/12 dark:bg-emerald-400/15',
    iconColor: 'text-emerald-600 dark:text-emerald-300',
    topAccent: 'border-t-4 border-t-emerald-500',
    activeRing: 'ring-2 ring-emerald-500/80 border-emerald-500/60',
  },
];

interface ToolHubProps {
  activeMode: StudioMode;
  activeToolMeta?: OpenPdfToolMeta | null;
  basePath?: string;
  isImporting: boolean;
  isStandalone?: boolean;
  isOnline?: boolean;
  offlineReady?: boolean;
  onSelectMode: (mode: StudioMode) => void;
  onSelectToolSlug?: (slug: OpenPdfToolSlug) => void;
  onOpenFilePicker: (mode?: StudioMode) => void;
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

export const ToolHub: React.FC<ToolHubProps> = ({
  activeMode,
  activeToolMeta = null,
  basePath = '/',
  isImporting,
  isStandalone = false,
  isOnline = true,
  offlineReady = false,
  onSelectMode,
  onSelectToolSlug,
  onOpenFilePicker,
  onLoadSampleFiles,
  onInstallApp,
}) => {
  const activeSpec = TOOL_CARDS.find((c) => c.mode === activeMode) ?? TOOL_CARDS[0];
  const ActiveIcon = activeSpec.icon;
  const heroTitle = activeToolMeta ? activeToolMeta.name : activeSpec.title;
  const heroDescription = activeToolMeta ? activeToolMeta.description : activeSpec.description;

  return (
    <section aria-label="PDF and Image Tool Hub" className="mx-auto w-full max-w-6xl space-y-4 sm:space-y-7">
      {/* Hero Dropzone Card */}
      <div
        data-testid="empty-dropzone"
        className="relative overflow-hidden rounded-3xl border-2 border-dashed border-slate-300/90 bg-white p-4 text-center shadow-sm transition-colors hover:border-indigo-400 dark:border-slate-700/90 dark:bg-slate-900 sm:p-9"
      >
        <div className="mx-auto flex max-w-2xl flex-col items-center">
          <div className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5 sm:mb-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300 sm:text-xs">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>100% On-Device Privacy · Zero Uploads</span>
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

          <div
            className={`mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl sm:mb-3.5 sm:h-14 sm:w-14 ${activeSpec.iconBg} ${activeSpec.iconColor}`}
          >
            <ActiveIcon className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
          </div>

          <h1
            data-testid="hero-tool-heading"
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl"
          >
            {heroTitle}
          </h1>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-600 dark:text-slate-300 sm:mt-1.5 sm:text-base">
            {heroDescription}
          </p>

          {/* Primary & Sample CTAs */}
          <div className="mt-4 flex w-full flex-col items-stretch justify-center gap-2 sm:mt-5 sm:w-auto sm:flex-row sm:items-center sm:gap-2.5">
            <button
              type="button"
              data-testid="choose-files-cta"
              disabled={isImporting}
              onClick={() => onOpenFilePicker()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-base font-semibold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-60 sm:text-sm"
            >
              <Upload className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{isImporting ? 'Importing Files…' : 'Choose Files or Photos'}</span>
            </button>

            <button
              type="button"
              data-testid="load-sample-cta"
              data-agent-action="load-sample"
              disabled={isImporting}
              onClick={onLoadSampleFiles}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-base font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800 sm:text-sm"
            >
              <Sparkles className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              <span>Load Sample PDF</span>
            </button>

            {!isStandalone && onInstallApp && (
              <button
                type="button"
                data-testid="hub-install-app-cta"
                onClick={onInstallApp}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-base font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-[0.99] dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300 dark:hover:bg-indigo-900/50 sm:text-sm"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Install Offline App</span>
              </button>
            )}
          </div>

          <p className="mt-3 hidden text-xs text-slate-500 dark:text-slate-400 sm:block">
            Or drag and drop PDFs &amp; images anywhere on this page
          </p>

          {/* Format Pills */}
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
      </div>

      {/* Smallpdf-Inspired Workflow Cards */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            Quick-Switch Workflows
          </h2>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>No daily limits · Works offline</span>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TOOL_CARDS.map((card) => {
            const Icon = card.icon;
            const isSelected = card.mode === activeMode;
            return (
              <div
                key={card.mode}
                data-testid={`hub-card-${card.mode}`}
                className={`group flex flex-col justify-between rounded-2xl border bg-white p-4 text-left transition hover:shadow-md dark:bg-slate-900 ${card.topAccent} ${
                  isSelected
                    ? card.activeRing
                    : 'border-x-slate-200/90 border-b-slate-200/90 hover:border-slate-300 dark:border-x-slate-800 dark:border-b-slate-800 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${card.iconBg} ${card.iconColor}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {card.badge}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {card.description}
                  </p>
                </div>

                <div className="mt-4 flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectMode(card.mode)}
                    aria-pressed={isSelected}
                    className={`min-h-[44px] flex-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                      isSelected
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {isSelected ? 'Selected Mode' : 'Select Mode'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenFilePicker(card.mode)}
                    aria-label={`Add files for ${card.title}`}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-blue-600 transition hover:bg-blue-50 dark:border-slate-700 dark:text-blue-400 dark:hover:bg-blue-950/40"
                  >
                    + Files
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Crawlable All 17 OpenPDF Tools Directory (data-agent-tool="<slug>") */}
      <section aria-labelledby="all-17-openpdf-tools" className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2
            id="all-17-openpdf-tools"
            className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400"
          >
            All 17 Free Client-Side OpenPDF Tools
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Zero uploads · <code className="font-mono">window.openpdf</code> &amp; WebMCP ready
          </span>
        </div>

        <nav aria-label="All 17 OpenPDF Tools">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {OPENPDF_TOOLS.map((tool) => {
              const href = buildToolPath(tool.slug, basePath);
              const active = activeToolMeta?.slug === tool.slug;
              return (
                <a
                  key={tool.slug}
                  href={href}
                  data-testid={`tool-card-${tool.slug}`}
                  data-agent-tool={tool.slug}
                  onClick={(e) => {
                    if (
                      !onSelectToolSlug ||
                      e.metaKey ||
                      e.ctrlKey ||
                      e.shiftKey ||
                      e.altKey ||
                      e.button !== 0
                    ) {
                      return;
                    }
                    e.preventDefault();
                    onSelectToolSlug(tool.slug);
                  }}
                  className={`flex min-h-[68px] flex-col justify-between rounded-2xl border bg-white p-3 text-left transition hover:border-indigo-400 hover:shadow-xs dark:bg-slate-900 ${
                    active
                      ? 'border-indigo-600 ring-1 ring-indigo-600 dark:border-indigo-400'
                      : 'border-slate-200/90 dark:border-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 sm:text-sm dark:text-white">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: tool.accent }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{tool.name}</span>
                  </span>
                  <span className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-600 dark:text-slate-400">
                    {tool.description}
                  </span>
                </a>
              );
            })}
          </div>
        </nav>
      </section>
    </section>
  );
};
