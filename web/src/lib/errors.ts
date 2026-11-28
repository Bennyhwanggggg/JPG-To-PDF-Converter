export class StudioFileError extends Error {
  readonly code: 'encrypted-pdf' | 'corrupt-pdf' | 'corrupt-image' | 'unsupported-heic' | 'unsupported-format';
  readonly filename: string;

  constructor(
    code: StudioFileError['code'],
    filename: string,
    message: string,
  ) {
    super(message);
    this.name = 'StudioFileError';
    this.code = code;
    this.filename = filename;
  }
}

export function isEncryptedPdfError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof StudioFileError && err.code === 'encrypted-pdf') return true;
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  return (
    name === 'PasswordException' ||
    name === 'EncryptedPDFError' ||
    /password|encrypted|decrypt/i.test(msg)
  );
}

export function translatePdfError(err: unknown, filename: string): StudioFileError {
  if (err instanceof StudioFileError) return err;
  if (isEncryptedPdfError(err)) {
    return new StudioFileError(
      'encrypted-pdf',
      filename,
      `${filename} is password-protected. Please unlock or decrypt it before uploading.`,
    );
  }
  return new StudioFileError(
    'corrupt-pdf',
    filename,
    `${filename} appears corrupt or is not a valid PDF file.`,
  );
}

export function translateImageError(err: unknown, filename: string): StudioFileError {
  if (err instanceof StudioFileError) return err;
  return new StudioFileError(
    'corrupt-image',
    filename,
    `${filename} appears corrupt or is not a valid image file.`,
  );
}

export function createHeicUnsupportedError(filename: string): StudioFileError {
  return new StudioFileError(
    'unsupported-heic',
    filename,
    `${filename} uses HEIC/HEIF encoding, which this browser cannot decode natively. Convert to JPG/PNG or use the Python CLI (pip install pillow-heif && python main.py img2pdf "${filename}" -o output.pdf).`,
  );
}

export function translateStudioFileError(
  err: unknown,
  filename: string,
  hint: 'pdf' | 'image' | 'unknown' = 'unknown',
): StudioFileError {
  if (err instanceof StudioFileError) return err;
  if (isEncryptedPdfError(err)) {
    return translatePdfError(err, filename);
  }
  const lower = filename.toLowerCase();
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
    return createHeicUnsupportedError(filename);
  }
  if (hint === 'pdf' || lower.endsWith('.pdf')) {
    return translatePdfError(err, filename);
  }
  if (hint === 'image') {
    return translateImageError(err, filename);
  }
  return new StudioFileError(
    'unsupported-format',
    filename,
    `${filename} is not a supported PDF or image format. Supported: PDF, JPG, PNG, WebP, GIF, BMP, SVG, AVIF, TIFF, ICO.`,
  );
}
