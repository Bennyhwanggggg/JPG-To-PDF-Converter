import {
  FileImage,
  FilePlus2,
  Files,
  ImageDown,
  Keyboard,
  Layers,
  Moon,
  Scissors,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { ToolMode } from '../types/studio';

interface HeaderProps {
  activeTool: ToolMode;
  onSelectTool: (tool: ToolMode) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenFilePicker: () => void;
  onLoadSamples: () => void;
  onOpenShortcuts: () => void;
  isBusy: boolean;
  pageCount: number;
}

const TOOL_TABS: Array<{
  id: ToolMode;
  label: string;
  shortLabel: string;
  icon: typeof Layers;
  testId: string;
}> = [
  {
    id: 'organize',
    label: 'Organize & Merge',
    shortLabel: 'Organize',
    icon: Layers,
    testId: 'tab-organize',
  },
  {
    id: 'images-to-pdf',
    label: 'Images to PDF',
    shortLabel: 'Img → PDF',
    icon: FileImage,
    testId: 'tab-images-to-pdf',
  },
  {
    id: 'pdf-to-images',
    label: 'PDF to Images',
    shortLabel: 'PDF → Img',
    icon: ImageDown,
    testId: 'tab-pdf-to-images',
  },
  {
    id: 'split',
    label: 'Split & Extract',
    shortLabel: 'Split',
    icon: Scissors,
    testId: 'tab-split',
  },
];

export function Header({
  activeTool,
  onSelectTool,
  isDark,
  onToggleTheme,
  onOpenFilePicker,
  onLoadSamples,
  onOpenShortcuts,
  isBusy,
  pageCount,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/90">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand & Privacy Guarantee */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/25">
            <Files className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                PDF &amp; Image Studio
              </h1>
              {pageCount > 0 ? (
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                  {pageCount} {pageCount === 1 ? 'page' : 'pages'}
                </span>
              ) : null}
            </div>
            <div
              data-testid="privacy-badge"
              className="mt-0.5 inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>100% Client-Side • Files Never Leave Your Browser</span>
            </div>
          </div>
        </div>

        {/* Tool Mode Navigation Tabs */}
        <nav
          aria-label="Studio tools"
          role="tablist"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 lg:order-2 lg:w-auto dark:bg-slate-900"
        >
          {TOOL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTool === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={tab.testId}
                onClick={() => onSelectTool(tab.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold whitespace-nowrap transition sm:text-sm lg:flex-initial ${
                  active
                    ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                    : 'text-slate-600 hover:bg-white/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
              </button>
            );
          })}
        </nav>

        {/* Action Buttons */}
        <div className="order-2 flex items-center gap-2 lg:order-3">
          <button
            type="button"
            data-testid="btn-load-samples"
            disabled={isBusy}
            onClick={onLoadSamples}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 sm:text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden md:inline">Load Sample Files</span>
            <span className="md:hidden">Samples</span>
          </button>

          <button
            type="button"
            data-testid="btn-add-files"
            disabled={isBusy}
            onClick={onOpenFilePicker}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50 sm:text-sm"
          >
            <FilePlus2 className="h-4 w-4" />
            <span>Add Files</span>
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts"
            className="hidden rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 sm:inline-flex dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <Keyboard className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-testid="btn-theme-toggle"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex rounded-lg border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </header>
  );
}
