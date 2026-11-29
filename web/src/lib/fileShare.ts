export interface ShareLikeNavigator {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data?: ShareData) => boolean;
}

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported';

export function buildExportFile(blob: Blob, filename: string, mimeType: string): File {
  return new File([blob], filename, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

/**
 * Checks whether the current browser supports Web Share Level 2 file sharing
 * (e.g. Mobile Safari on iOS/iPadOS -> "Save to Files", "AirDrop", "Books").
 */
export function canShareExportedFile(
  blob: Blob,
  filename: string,
  mimeType: string,
  nav: ShareLikeNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function') {
    return false;
  }
  try {
    const file = buildExportFile(blob, filename, mimeType);
    return nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Invokes native Web Share sheet (`navigator.share({ files: [file], title })`),
 * gracefully handling user sheet dismissal (`AbortError` -> `'cancelled'`) and
 * falling back cleanly (`'unsupported'`) when file sharing is unavailable.
 */
export async function shareExportedFile(
  blob: Blob,
  filename: string,
  mimeType: string,
  nav: ShareLikeNavigator | undefined = typeof navigator !== 'undefined' ? navigator : undefined
): Promise<ShareOutcome> {
  if (!canShareExportedFile(blob, filename, mimeType, nav) || !nav?.share) {
    return 'unsupported';
  }

  try {
    const file = buildExportFile(blob, filename, mimeType);
    await nav.share({
      files: [file],
      title: filename,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 60_000);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
