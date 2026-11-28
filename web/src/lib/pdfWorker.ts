import * as pdfjsLib from 'pdfjs-dist';

let workerConfigured = false;

/**
 * Initializes `pdfjs-dist` using a strictly local Vite-bundled worker URL
 * (`new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url)`),
 * avoiding any external CDN dependency and resolving cleanly under any `base` path.
 */
export function getPdfJs(): typeof pdfjsLib {
  if (!workerConfigured && typeof window !== 'undefined' && typeof Worker !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    workerConfigured = true;
  }
  return pdfjsLib;
}
