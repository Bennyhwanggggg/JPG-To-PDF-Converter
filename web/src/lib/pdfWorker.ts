import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let workerConfigured = false;

export function resolvePdfWorkerUrl(rawUrl: string = pdfWorkerUrl): string {
  if (
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('/') ||
    rawUrl.startsWith('blob:') ||
    rawUrl.startsWith('data:')
  ) {
    return rawUrl;
  }
  try {
    return new URL(rawUrl, import.meta.url).href;
  } catch {
    return rawUrl;
  }
}

export function getPdfJs(): typeof pdfjsLib {
  if (!workerConfigured) {
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      pdfjsLib.GlobalWorkerOptions.workerSrc = resolvePdfWorkerUrl(pdfWorkerUrl);
    }
    workerConfigured = true;
  }
  return pdfjsLib;
}
