import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Laptop,
  MonitorDown,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import type { InstallPlatform } from '../lib/pwa';

interface InstallAppModalProps {
  open: boolean;
  platform: InstallPlatform;
  isOnline: boolean;
  offlineReady: boolean;
  canPromptInstall: boolean;
  onTriggerNativeInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  onClose: () => void;
}

type GuideTab = 'ios-safari' | 'macos-safari' | 'desktop-chrome';

function platformToInitialTab(platform: InstallPlatform): GuideTab {
  if (platform === 'ios-safari') return 'ios-safari';
  if (platform === 'macos-safari') return 'macos-safari';
  return 'desktop-chrome';
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  platform,
  isOnline,
  offlineReady,
  canPromptInstall,
  onTriggerNativeInstall,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>(() => platformToInitialTab(platform));

  useEffect(() => {
    if (open) {
      setActiveTab(platformToInitialTab(platform));
    }
  }, [open, platform]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const offlineStatusText = !isOnline
    ? 'Working Offline — All 17 tools run locally on this device'
    : offlineReady
      ? 'Offline Ready — All 17 PDF tools cached on this device'
      : 'On-Device Processing — Zero uploads, works offline once installed';

  return (
    <div
      data-testid="install-app-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="safe-sheet-bottom relative max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-slate-200/80 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800/90 dark:bg-[#111624]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-white dark:text-slate-950">
              <MonitorDown className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="install-app-modal-title"
                className="text-base font-semibold tracking-tight text-slate-900 dark:text-white"
              >
                Install OpenPDF
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Launch from Home Screen or Dock, even offline.
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="install-modal-close"
            onClick={onClose}
            aria-label="Close install instructions"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          data-testid="install-modal-offline-status"
          className={`mt-4 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
            !isOnline
              ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200'
              : 'border-emerald-200/80 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-200'
          }`}
        >
          {!isOnline ? (
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          )}
          <span>{offlineStatusText}</span>
        </div>

        {canPromptInstall && (
          <div className="mt-4">
            <button
              type="button"
              data-testid="install-modal-native-cta"
              onClick={async () => {
                const outcome = await onTriggerNativeInstall();
                if (outcome === 'accepted') {
                  onClose();
                }
              }}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-100"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Install App</span>
            </button>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Platform installation guides"
          className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100/90 p-1 dark:bg-slate-800/80"
        >
          <button
            type="button"
            role="tab"
            data-testid="install-tab-ios"
            aria-selected={activeTab === 'ios-safari'}
            onClick={() => setActiveTab('ios-safari')}
            className={`flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition sm:text-xs lg:min-h-9 ${
              activeTab === 'ios-safari'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">iPhone / iPad</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="install-tab-macos"
            aria-selected={activeTab === 'macos-safari'}
            onClick={() => setActiveTab('macos-safari')}
            className={`flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition sm:text-xs lg:min-h-9 ${
              activeTab === 'macos-safari'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Laptop className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">macOS Safari</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="install-tab-desktop"
            aria-selected={activeTab === 'desktop-chrome'}
            onClick={() => setActiveTab('desktop-chrome')}
            className={`flex min-h-11 items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition sm:text-xs lg:min-h-9 ${
              activeTab === 'desktop-chrome'
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <MonitorDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Chrome / Edge</span>
          </button>
        </div>

        <div
          data-testid="install-steps-panel"
          className="mt-3.5 rounded-2xl border border-slate-200/75 bg-slate-50/70 p-4 dark:border-slate-800/80 dark:bg-slate-900/60"
        >
          {activeTab === 'ios-safari' && (
            <ol
              data-testid="install-instructions-ios"
              className="space-y-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300"
            >
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  1
                </span>
                <span>
                  Tap{' '}
                  <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                    <Share className="inline h-3.5 w-3.5" aria-hidden="true" />
                    Share
                  </strong>{' '}
                  in the Safari toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  2
                </span>
                <span>
                  Scroll down and tap{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    &ldquo;Add to Home Screen&rdquo;
                  </strong>
                  .
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  3
                </span>
                <span>
                  Tap <strong className="font-semibold text-slate-900 dark:text-white">Add</strong> to launch full-screen offline.
                </span>
              </li>
            </ol>
          )}

          {activeTab === 'macos-safari' && (
            <ol
              data-testid="install-instructions-macos"
              className="space-y-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300"
            >
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  1
                </span>
                <span>
                  In the Safari menu bar, choose{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    File &rarr; Add to Dock...
                  </strong>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  2
                </span>
                <span>
                  Click <strong className="font-semibold text-slate-900 dark:text-white">Add</strong> to pin OpenPDF to your Dock.
                </span>
              </li>
            </ol>
          )}

          {activeTab === 'desktop-chrome' && (
            <ol
              data-testid="install-instructions-desktop"
              className="space-y-2.5 text-xs leading-relaxed text-slate-600 sm:text-sm dark:text-slate-300"
            >
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  1
                </span>
                <span>
                  Click the{' '}
                  <strong className="font-semibold text-slate-900 dark:text-white">
                    Install icon in the address bar
                  </strong>
                  .
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-semibold text-white dark:bg-white dark:text-slate-950">
                  2
                </span>
                <span>
                  Confirm <strong className="font-semibold text-slate-900 dark:text-white">Install</strong> to open PDFs directly from your desktop.
                </span>
              </li>
            </ol>
          )}
        </div>
      </div>
    </div>
  );
};
