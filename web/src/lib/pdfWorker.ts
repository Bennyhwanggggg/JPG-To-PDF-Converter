import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let workerConfigured = false;

export function getPdfJs(): typeof pdfjsLib {
  if (!workerConfigured) {
    if (typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    }
    workerConfigured = true;
  }
  return pdfjsLib;
}
