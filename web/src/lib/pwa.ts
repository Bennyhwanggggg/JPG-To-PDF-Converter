import { useCallback, useEffect, useRef, useState } from 'react';

export type InstallPlatform = 'ios-safari' | 'macos-safari' | 'chromium' | 'other';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface LaunchFileHandleLike {
  kind?: string;
  name?: string;
  getFile: () => Promise<File>;
}

export interface LaunchParamsLike {
  files?: readonly LaunchFileHandleLike[];
  targetURL?: string;
}

export interface LaunchQueueLike {
  setConsumer: (consumer: (launchParams: LaunchParamsLike) => void | Promise<void>) => void;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
  install?: () => Promise<void>;
}

interface WindowWithLaunchQueue extends Window {
  launchQueue?: LaunchQueueLike;
}

/**
 * Pure platform detector for tailoring PWA install instructions across
 * iPhone/iPad Safari, macOS Safari ("File -> Add to Dock..."), and Chromium desktop/Android.
 */
export function detectInstallPlatform(
  userAgent?: string,
  maxTouchPoints?: number,
  vendor?: string,
): InstallPlatform {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent || '' : '');
  const touchPoints =
    maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);
  const ven = vendor ?? (typeof navigator !== 'undefined' ? navigator.vendor || '' : '');

  const isIPhoneOrIPod = /iPhone|iPod/i.test(ua);
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
  if (isIPhoneOrIPod || isIPad) {
    return 'ios-safari';
  }

  const isChromiumLike =
    /Chrome|Chromium|Edg\//i.test(ua) && !/Firefox|FxiOS/i.test(ua);
  if (isChromiumLike) {
    return 'chromium';
  }

  const isMacSafari =
    /Macintosh/i.test(ua) &&
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|Edg\/|Firefox|OPR\//i.test(ua) &&
    (/Apple/i.test(ven) || ven === '');
  if (isMacSafari) {
    return 'macos-safari';
  }

  return 'other';
}

/**
 * Detects whether OpenPDF is currently running inside an installed OS app window
 * (`standalone`, `window-controls-overlay`, or iOS Home Screen `navigator.standalone`).
 */
export function detectStandaloneMode(
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
  nav: Navigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined,
): boolean {
  if (!win) return false;
  try {
    if (typeof win.matchMedia === 'function') {
      if (win.matchMedia('(display-mode: standalone)').matches) return true;
      if (win.matchMedia('(display-mode: window-controls-overlay)').matches) return true;
    }
  } catch {
    // ignore matchMedia errors in synthetic test environments
  }
  if ((nav as NavigatorWithStandalone | undefined)?.standalone === true) {
    return true;
  }
  return false;
}

/**
 * Resolves the Service Worker script URL from Vite's `BASE_URL`.
 */
export function resolveServiceWorkerUrl(baseUrl: string = '/'): string {
  const raw = String(baseUrl || '/').trim();
  if (!raw || raw === '/' || raw === '.' || raw === './') {
    return '/sw.js';
  }
  const normalized = raw.startsWith('/') ? raw : `/${raw}`;
  const withSlash = normalized.endsWith('/') ? normalized : `${normalized}/`;
  return `${withSlash.replace(/\/{2,}/g, '/')}sw.js`;
}

/**
 * Converts OS-launched `FileSystemFileHandle` entries from `launchParams` into `File` objects.
 */
export async function extractFilesFromLaunchParams(
  launchParams: LaunchParamsLike | null | undefined,
): Promise<File[]> {
  if (!launchParams || !Array.isArray(launchParams.files) || launchParams.files.length === 0) {
    return [];
  }
  const resolved: File[] = [];
  for (const handle of launchParams.files) {
    if (!handle || typeof handle.getFile !== 'function') continue;
    try {
      const file = await handle.getFile();
      if (file) {
        resolved.push(file);
      }
    } catch {
      // Skip unreadable file handles without failing remaining launched files
    }
  }
  return resolved;
}

/**
 * Wires `window.launchQueue.setConsumer` so double-clicking `.pdf`, `.jpg`, `.png`, or `.webp`
 * files on macOS/Windows/Linux opens them directly inside the installed OpenPDF PWA.
 */
export function registerLaunchQueueFileConsumer(
  onFiles: (files: File[]) => void | Promise<void>,
  win: Window | undefined = typeof window !== 'undefined' ? window : undefined,
): boolean {
  const hostWin = win as WindowWithLaunchQueue | undefined;
  if (!hostWin?.launchQueue || typeof hostWin.launchQueue.setConsumer !== 'function') {
    return false;
  }

  hostWin.launchQueue.setConsumer(async (launchParams) => {
    const files = await extractFilesFromLaunchParams(launchParams);
    if (files.length > 0) {
      await onFiles(files);
    }
  });
  return true;
}

export interface PwaStateSnapshot {
  isOnline: boolean;
  isStandalone: boolean;
  offlineReady: boolean;
  updateAvailable: boolean;
  canPromptInstall: boolean;
  platform: InstallPlatform;
  triggerInstallPrompt: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
  applySwUpdate: () => void;
}

export function usePwaStatus(options?: { enableSw?: boolean; baseUrl?: string }): PwaStateSnapshot {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(() => detectStandaloneMode());
  const [offlineReady, setOfflineReady] = useState<boolean>(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
    return Boolean(navigator.serviceWorker.controller);
  });
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform] = useState<InstallPlatform>(() => detectInstallPlatform());

  const waitingWorkerRef = useRef<ServiceWorker | null>(null);
  const reloadingOnUpdateRef = useRef<boolean>(false);

  // 1. Track online / offline transitions
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOnline = () => setIsOnline(navigator.onLine !== false);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    syncOnline();
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // 2. Track standalone / window-controls-overlay display-mode changes
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const standaloneMq = window.matchMedia('(display-mode: standalone)');
    const wcoMq = window.matchMedia('(display-mode: window-controls-overlay)');
    const syncStandalone = () => setIsStandalone(detectStandaloneMode());

    standaloneMq.addEventListener?.('change', syncStandalone);
    wcoMq.addEventListener?.('change', syncStandalone);
    return () => {
      standaloneMq.removeEventListener?.('change', syncStandalone);
      wcoMq.removeEventListener?.('change', syncStandalone);
    };
  }, []);

  // 3. Capture `beforeinstallprompt` & `appinstalled`
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // 4. Register `/sw.js` cleanly in production / preview builds
  const baseUrl = options?.baseUrl ?? import.meta.env.BASE_URL ?? '/';
  const shouldEnableSw = options?.enableSw ?? Boolean(import.meta.env.PROD);

  useEffect(() => {
    if (!shouldEnableSw) return;
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    let cancelled = false;
    const hadInitialController = Boolean(navigator.serviceWorker.controller);
    if (hadInitialController) {
      setOfflineReady(true);
    }

    const onControllerChange = () => {
      if (cancelled) return;
      setOfflineReady(true);
      if (reloadingOnUpdateRef.current) {
        reloadingOnUpdateRef.current = false;
        window.location.reload();
      }
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    const registerSw = async () => {
      try {
        const swUrl = resolveServiceWorkerUrl(baseUrl);
        const scope = swUrl.slice(0, -'sw.js'.length) || '/';
        const registration = await navigator.serviceWorker.register(swUrl, { scope });
        if (cancelled) return;

        if (registration.active || navigator.serviceWorker.controller) {
          setOfflineReady(true);
        }

        if (registration.waiting && navigator.serviceWorker.controller) {
          waitingWorkerRef.current = registration.waiting;
          setUpdateAvailable(true);
        }

        const trackInstallingWorker = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (cancelled) return;
            if (worker.state === 'installed') {
              if (navigator.serviceWorker.controller && hadInitialController) {
                waitingWorkerRef.current = worker;
                setUpdateAvailable(true);
              } else {
                setOfflineReady(true);
              }
            } else if (worker.state === 'activated') {
              setOfflineReady(true);
            }
          });
        };

        trackInstallingWorker(registration.installing);
        registration.addEventListener('updatefound', () => {
          trackInstallingWorker(registration.installing);
        });

        navigator.serviceWorker.ready
          .then((readyReg) => {
            if (!cancelled && readyReg.active) {
              setOfflineReady(true);
            }
          })
          .catch(() => {});
      } catch {
        // Degrade gracefully when Service Workers are blocked (e.g. restricted private iframe)
      }
    };

    if (document.readyState === 'complete') {
      void registerSw();
    } else {
      window.addEventListener('load', registerSw, { once: true });
    }

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('load', registerSw);
    };
  }, [shouldEnableSw, baseUrl]);

  const triggerInstallPrompt = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (!deferredPrompt) {
      return 'unavailable';
    }
    const promptEvent = deferredPrompt;
    setDeferredPrompt(null);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const applySwUpdate = useCallback(() => {
    const waiting = waitingWorkerRef.current;
    if (!waiting) return;
    reloadingOnUpdateRef.current = true;
    setUpdateAvailable(false);
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, []);

  return {
    isOnline,
    isStandalone,
    offlineReady,
    updateAvailable,
    canPromptInstall: Boolean(deferredPrompt),
    platform,
    triggerInstallPrompt,
    applySwUpdate,
  };
}
