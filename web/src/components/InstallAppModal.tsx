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
  Zap,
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
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const offlineStatusText = !isOnline
    ? '⚡ Working Offline — Files processed 100% locally'
    : offlineReady
      ? '✓ Offline Ready — All 17 PDF tools cached on this device'
      : '✓ 100% On-Device — Zero uploads · Ready for offline install';

  return (
    <div
      data-testid="install-app-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="safe-sheet-bottom relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-slate-200/90 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
              <MonitorDown className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="install-app-modal-title"
                className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white"
              >
                Install OpenPDF as an App
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Instant launch from Home Screen or Dock · Works 100% without internet
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="install-modal-close"
            onClick={onClose}
            aria-label="Close install instructions"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Live Offline Readiness Status Banner */}
        <div
          data-testid="install-modal-offline-status"
          className={`mt-4 flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs font-semibold ${
            !isOnline
              ? 'border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200'
              : 'border-emerald-200 bg-emerald-50/90 text-emerald-900 dark:border-emerald-900/70 dark:bg-emerald-950/45 dark:text-emerald-200'
          }`}
        >
          {!isOnline ? (
            <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          )}
          <span>{offlineStatusText}</span>
        </div>

        {/* Direct Native Prompt CTA if Chromium beforeinstallprompt is ready */}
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
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-sm shadow-indigo-600/25 transition hover:bg-indigo-700"
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Install OpenPDF Now</span>
            </button>
          </div>
        )}

        {/* Platform Guide Switcher */}
        <div
          role="tablist"
          aria-label="Platform installation guides"
          className="mt-4 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/90"
        >
          <button
            type="button"
            role="tab"
            data-testid="install-tab-ios"
            aria-selected={activeTab === 'ios-safari'}
            onClick={() => setActiveTab('ios-safari')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition sm:text-xs ${
              activeTab === 'ios-safari'
                ? 'bg-white text-indigo-600 shadow-2xs dark:bg-indigo-600 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition sm:text-xs ${
              activeTab === 'macos-safari'
                ? 'bg-white text-indigo-600 shadow-2xs dark:bg-indigo-600 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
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
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold transition sm:text-xs ${
              activeTab === 'desktop-chrome'
                ? 'bg-white text-indigo-600 shadow-2xs dark:bg-indigo-600 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            <MonitorDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate sm:hidden">Desktop</span>
            <span className="hidden truncate sm:inline">Chrome / Edge</span>
          </button>
        </div>

        {/* Platform-Specific Step-by-Step Instructions */}
        <div
          data-testid="install-steps-panel"
          className="mt-4 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/50"
        >
          {activeTab === 'ios-safari' && (
            <div className="space-y-3" data-testid="install-instructions-ios">
              <p className="text-xs font-semibold tracking-wide text-indigo-600 uppercase dark:text-indigo-400">
                iPhone &amp; iPad Safari
              </p>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    1
                  </span>
                  <span>
                    Tap{' '}
                    <strong className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                      <Share className="inline h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                      Share
                    </strong>{' '}
                    in the Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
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
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    3
                  </span>
                  <span>
                    Tap <strong className="font-semibold text-slate-900 dark:text-white">Add</strong>{' '}
                    — OpenPDF opens full-screen from your Home Screen and runs 100% offline.
                  </span>
                </li>
              </ol>
            </div>
          )}

          {activeTab === 'macos-safari' && (
            <div className="space-y-3" data-testid="install-instructions-macos">
              <p className="text-xs font-semibold tracking-wide text-indigo-600 uppercase dark:text-indigo-400">
                macOS Safari (Sonoma &amp; Newer)
              </p>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    1
                  </span>
                  <span>
                    In the macOS Safari menu bar, choose{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      File &rarr; Add to Dock...
                    </strong>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    2
                  </span>
                  <span>
                    Click <strong className="font-semibold text-slate-900 dark:text-white">Add</strong>{' '}
                    to pin OpenPDF as a standalone macOS app with full offline support.
                  </span>
                </li>
              </ol>
            </div>
          )}

          {activeTab === 'desktop-chrome' && (
            <div className="space-y-3" data-testid="install-instructions-desktop">
              <p className="text-xs font-semibold tracking-wide text-indigo-600 uppercase dark:text-indigo-400">
                Chrome, Edge &amp; Android
              </p>
              <ol className="space-y-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm dark:text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    1
                  </span>
                  <span>
                    Click the{' '}
                    <strong className="font-semibold text-slate-900 dark:text-white">
                      Install icon in the address bar
                    </strong>{' '}
                    (or open browser menu <strong className="font-semibold">&vellip; &rarr; Install OpenPDF</strong>).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    2
                  </span>
                  <span>
                    Confirm <strong className="font-semibold text-slate-900 dark:text-white">Install</strong>{' '}
                    — double-clicking <code className="rounded bg-slate-200/80 px-1 py-0.5 text-[11px] dark:bg-slate-700">.pdf</code>,{' '}
                    <code className="rounded bg-slate-200/80 px-1 py-0.5 text-[11px] dark:bg-slate-700">.jpg</code>,{' '}
                    <code className="rounded bg-slate-200/80 px-1 py-0.5 text-[11px] dark:bg-slate-700">.png</code>, or{' '}
                    <code className="rounded bg-slate-200/80 px-1 py-0.5 text-[11px] dark:bg-slate-700">.webp</code>{' '}
                    files opens them directly in OpenPDF!
                  </span>
                </li>
              </ol>
            </div>
          )}
        </div>

        {/* Native App Benefits Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1 font-medium">
            <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
            <span>Zero server uploads · Airplane-mode safe</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
