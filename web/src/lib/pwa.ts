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

export const SERVICE_WORKER_REGISTER_OPTIONS = {
  updateViaCache: 'none' as ServiceWorkerUpdateViaCache,
};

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
 * Unregisters any lingering localhost Service Workers and purges `openpdf-*` Cache Storage
 * buckets during `vite dev` (`import.meta.env.DEV`) so local development never serves stale
 * production assets.
 */
export async function unregisterDevServiceWorkers(
  nav: Pick<Navigator, 'serviceWorker'> | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined,
  cacheStorage: CacheStorage | undefined =
    typeof caches !== 'undefined' ? caches : undefined,
): Promise<number> {
  if (!nav || !('serviceWorker' in nav) || !nav.serviceWorker) {
    return 0;
  }
  let unregisteredCount = 0;
  try {
    if (typeof nav.serviceWorker.getRegistrations === 'function') {
      const registrations = await nav.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        const ok = await reg.unregister();
        if (ok) unregisteredCount += 1;
      }
    }
    if (cacheStorage && typeof cacheStorage.keys === 'function') {
      const keys = await cacheStorage.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('openpdf-'))
          .map((key) => cacheStorage.delete(key)),
      );
    }
  } catch {
    // Ignore restricted context errors
  }
  return unregisteredCount;
}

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

export function usePwaStatus(options?: {
  enableSw?: boolean;
  isDev?: boolean;
  baseUrl?: string;
}): PwaStateSnapshot {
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
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const reloadingOnUpdateRef = useRef<boolean>(false);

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

  const baseUrl = options?.baseUrl ?? import.meta.env.BASE_URL ?? '/';
  const isProdEnv = Boolean(import.meta.env.PROD);
  const isDevEnv = options?.isDev ?? Boolean(import.meta.env.DEV);
  const shouldEnableSw = options?.enableSw ?? isProdEnv;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    if (!('serviceWorker' in navigator)) return;

    if (!shouldEnableSw) {
      if (isDevEnv) {
        void unregisterDevServiceWorkers();
      }
      return;
    }

    let cancelled = false;
    if (navigator.serviceWorker.controller) {
      setOfflineReady(true);
    }

    const onControllerChange = () => {
      if (cancelled) return;
      setOfflineReady(true);
      setUpdateAvailable(false);
      if (reloadingOnUpdateRef.current) {
        reloadingOnUpdateRef.current = false;
        window.location.reload();
      }
    };

    const checkSwUpdateNow = () => {
      if (cancelled || navigator.onLine === false) return;
      const reg = registrationRef.current;
      if (reg && typeof reg.update === 'function') {
        void reg.update().catch(() => {});
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkSwUpdateNow();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', checkSwUpdateNow);

    const registerSw = async () => {
      try {
        const swUrl = resolveServiceWorkerUrl(baseUrl);
        const scope = swUrl.slice(0, -'sw.js'.length) || '/';
        const registration = await navigator.serviceWorker.register(swUrl, {
          scope,
          ...SERVICE_WORKER_REGISTER_OPTIONS,
        });
        if (cancelled) return;
        registrationRef.current = registration;

        if (registration.active || navigator.serviceWorker.controller) {
          setOfflineReady(true);
        }

        if (registration.waiting) {
          waitingWorkerRef.current = registration.waiting;
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        }

        const trackInstallingWorker = (worker: ServiceWorker | null) => {
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (cancelled) return;
            if (worker.state === 'installed') {
              if (registration.waiting) {
                waitingWorkerRef.current = registration.waiting;
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
              setOfflineReady(true);
            } else if (worker.state === 'activated') {
              setOfflineReady(true);
              setUpdateAvailable(false);
            }
          });
        };

        trackInstallingWorker(registration.installing);
        registration.addEventListener('updatefound', () => {
          trackInstallingWorker(registration.installing);
        });

        if (navigator.onLine !== false && typeof registration.update === 'function') {
          void registration.update().catch(() => {});
        }

        navigator.serviceWorker.ready
          .then((readyReg) => {
            if (!cancelled && readyReg.active) {
              setOfflineReady(true);
            }
          })
          .catch(() => {});
      } catch {
        // Degrade gracefully when Service Workers are blocked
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
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', checkSwUpdateNow);
      window.removeEventListener('load', registerSw);
    };
  }, [shouldEnableSw, isDevEnv, baseUrl]);

  const triggerInstallPrompt = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'unavailable'
  > => {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      setDeferredPrompt(null);
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        return choice.outcome === 'accepted' ? 'accepted' : 'dismissed';
      } catch {
        return 'dismissed';
      }
    }

    const nav = typeof navigator !== 'undefined' ? (navigator as NavigatorWithStandalone) : null;
    if (nav && typeof nav.install === 'function') {
      try {
        await nav.install();
        return 'accepted';
      } catch {
        return 'dismissed';
      }
    }

    return 'unavailable';
  }, [deferredPrompt]);

  const applySwUpdate = useCallback(() => {
    const waiting = waitingWorkerRef.current;
    if (!waiting) return;
    reloadingOnUpdateRef.current = true;
    setUpdateAvailable(false);
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }, []);

  const supportsWebInstall =
    typeof navigator !== 'undefined' &&
    typeof (navigator as NavigatorWithStandalone).install === 'function';

  return {
    isOnline,
    isStandalone,
    offlineReady,
    updateAvailable,
    canPromptInstall: Boolean(deferredPrompt) || supportsWebInstall,
    platform,
    triggerInstallPrompt,
    applySwUpdate,
  };
}
