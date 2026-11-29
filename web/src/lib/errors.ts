export type StudioErrorCode =
  | 'heic-unsupported'
  | 'encrypted-pdf'
  | 'corrupt-file'
  | 'unsupported-format'
  | 'invalid-range';

export class StudioError extends Error {
  readonly code: StudioErrorCode;
  readonly filename?: string;
  readonly cliHint?: string;

  constructor(
    code: StudioErrorCode,
    message: string,
    options?: { filename?: string; cliHint?: string }
  ) {
    super(message);
    this.name = 'StudioError';
    this.code = code;
    this.filename = options?.filename;
    this.cliHint = options?.cliHint;
  }
}

export class HeicUnsupportedError extends StudioError {
  constructor(filename: string) {
    const safeName = filename || 'photo.heic';
    super(
      'heic-unsupported',
      `Your browser does not include a native HEIC/HEIF decoder for "${safeName}" (Safari on iOS/macOS supports HEIC natively; Chromium and Firefox typically do not). Export the photo as JPEG/PNG first, or convert locally via the Python CLI with pillow-heif.`,
      {
        filename: safeName,
        cliHint: `pip install pillow-heif && imgpdf img2pdf "${safeName}" -o output.pdf`,
      }
    );
    this.name = 'HeicUnsupportedError';
  }
}

export class EncryptedPdfError extends StudioError {
  constructor(filename: string) {
    super(
      'encrypted-pdf',
      `"${filename}" is password-protected or encrypted. Remove password protection first before importing it into the browser studio.`,
      { filename }
    );
    this.name = 'EncryptedPdfError';
  }
}

export class CorruptDocumentError extends StudioError {
  constructor(filename: string, detail?: string) {
    super(
      'corrupt-file',
      detail
        ? `"${filename}" could not be decoded (${detail}). Verify that the file is not empty, truncated, or damaged.`
        : `"${filename}" appears to be empty, truncated, or corrupted and could not be decoded.`,
      { filename }
    );
    this.name = 'CorruptDocumentError';
  }
}

export class UnsupportedFormatError extends StudioError {
  constructor(filename: string) {
    super(
      'unsupported-format',
      `"${filename}" is not a supported format. Drop PDF, JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, ICO, or HEIC files.`,
      { filename }
    );
    this.name = 'UnsupportedFormatError';
  }
}
