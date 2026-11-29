#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_SITE_ORIGIN = 'https://bennyhwanggggg.github.io';
export const DEFAULT_BASE_PATH = '/JPG-To-PDF-Converter/';
export const CANONICAL_BASE_URL = 'https://bennyhwanggggg.github.io/JPG-To-PDF-Converter';
export const CANONICAL_SITE_URL = `${DEFAULT_SITE_ORIGIN}${DEFAULT_BASE_PATH}`;

export function resolveDefaultSiteOrigin(_basePath = DEFAULT_BASE_PATH) {
  return DEFAULT_SITE_ORIGIN;
}
export const OPENPDF_VERSION = '3.1.0';
export const GITHUB_REPO_URL = 'https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter';
export const SECURITY_TXT_EXPIRES = '2027-12-31T23:59:59.000Z';

export const HOME_PAGE_SEO = {
  title: 'OpenPDF — Free Online PDF Tools • No Limits, No Sign-Up, 100% Private',
  h1: 'OpenPDF — 17 Free Client-Side Online PDF Tools',
  description:
    'OpenPDF is the 100% Free Forever, Unlimited, Zero-Upload PDF suite. Merge, Split, Organise, Compress, Sign, Redact, Edit, Scan, Convert, Unlock, Crop, Rotate, Watermark & Compare PDFs 100% client-side in your browser — files never leave your device.',
  faqs: [
    {
      question: 'Do my PDF files or passwords ever get uploaded to a server?',
      answer:
        'Never. OpenPDF executes 100% client-side inside your browser using WebAssembly, Web Workers, and HTML5 Canvas. Zero bytes, filenames, or passwords ever leave your phone or computer.',
    },
    {
      question: 'Is OpenPDF truly 100% free with no daily limits, watermarks, or Pro paywalls?',
      answer:
        'Yes. All 17 OpenPDF tools — including Extreme PDF Compression, Camera Document Scanning, e-Signatures, and Permanent Pixel-Flattened Redaction — are 100% free forever with unlimited files, unlimited pages, no sign-ups, no ads, and zero promotional watermarks.',
    },
    {
      question: 'How can AI agents automate OpenPDF tools in-browser or via CLI?',
      answer:
        'Browser agents can call window.openpdf.run(slug, params), use WebMCP (document.modelContext / navigator.modelContext), pass URL deep-link query params (?sample=1&level=extreme), target deterministic data-agent-* DOM attributes, or run the companion Python CLI imgpdf.',
    },
    {
      question: 'Does OpenPDF work smoothly on iPhone & iPad Mobile Safari?',
      answer:
        'Yes. OpenPDF is engineered first-class for iOS Mobile Safari with dynamic viewport sizing, >= 16px zero-zoom inputs, pointer-event touch reordering and drawing, bounded canvas memory, and native iOS Share Sheet ("Save to Files" & AirDrop) integration.',
    },
  ],
};

const PDF_MIME = ['application/pdf'];
const IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/tiff',
  'image/svg+xml',
  'image/avif',
  'image/x-icon',
  'image/heic',
];

export const SEO_TOOL_CATALOG = [
  {
    slug: 'merge-pdf',
    name: 'Merge PDF',
    category: 'organize',
    description:
      'Combine multiple PDF documents and images into a single ordered PDF directly in your browser.',
    seoTitle: 'Merge PDF Online — Free, Unlimited & No Upload | OpenPDF',
    seoDescription:
      'Combine multiple PDF files and images in exact visual order 100% client-side in your browser. Free forever, unlimited files, no sign-up, zero server uploads.',
    keywords: ['merge pdf', 'combine pdf', 'join pdf files', 'free pdf merger', 'private pdf merge'],
    acceptedMimeTypes: [...PDF_MIME, ...IMAGE_MIMES],
    urlParams: ['?sample=1', '?output=merged-packet'],
    agentExample: `await window.openpdf.run('merge-pdf', { files: [pdfBytesA, pdfBytesB], outputName: 'combined' })`,
    cliExample: 'imgpdf merge part1.pdf part2.pdf -o combined.pdf',
    inputSchema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          minItems: 1,
          description: 'Ordered PDF or image inputs (Uint8Array, ArrayBuffer, Blob, File, base64, or data URL).',
          items: { type: 'string' },
        },
        pageSize: { type: 'string', enum: ['fit', 'a4', 'letter', 'legal'], default: 'fit' },
        orientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'], default: 'auto' },
        outputName: { type: 'string', default: 'merged-document' },
      },
    },
    faqs: [
      {
        question: 'How many PDF files can I merge at once in OpenPDF?',
        answer:
          'There is no artificial file or page cap. Drop dozens of PDFs and images, drag to reorder them, and export one merged PDF locally.',
      },
      {
        question: 'Does merging PDFs reduce vector text quality?',
        answer:
          'No. OpenPDF copies original PDF vector streams losslessly so text, links, and sharp vector graphics stay crisp.',
      },
    ],
  },
  {
    slug: 'split-pdf',
    name: 'Split PDF',
    category: 'organize',
    description:
      'Extract custom page ranges, split every N pages, or burst a PDF into individual single-page PDFs.',
    seoTitle: 'Split PDF Online — Extract Pages & Burst to ZIP Free | OpenPDF',
    seoDescription:
      'Split PDF files by page ranges (e.g. 1-3, 5, 8-10), fixed intervals, or single pages without uploading your document. Instant local ZIP or PDF download.',
    keywords: ['split pdf', 'extract pdf pages', 'separate pdf', 'burst pdf', 'free pdf splitter'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?ranges=1-2'],
    agentExample: `await window.openpdf.run('split-pdf', { file: pdfBytes, ranges: '1-2', mergeRanges: true })`,
    cliExample: 'imgpdf split input.pdf --pages "1-3,5" -o extracted.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF (Uint8Array, ArrayBuffer, Blob, File, base64, or data URL).' },
        ranges: { type: 'string', description: '1-based page range expression such as "1-3, 5".', default: '1' },
        strategy: { type: 'string', enum: ['custom-ranges', 'every-n', 'burst'], default: 'custom-ranges' },
        everyNPages: { type: 'integer', minimum: 1, default: 1 },
        mergeRanges: { type: 'boolean', default: true },
        outputName: { type: 'string', default: 'split-document' },
      },
    },
    faqs: [
      {
        question: 'How do I extract specific non-contiguous pages from a PDF?',
        answer:
          'Enter a range expression such as "1-3, 5, 8-10" to extract those exact pages into separate PDFs or a single combined extract.',
      },
      {
        question: 'Can I download all split PDF parts at once?',
        answer:
          'Yes. Multi-file splits can be downloaded individually or bundled locally into a single .zip archive.',
      },
    ],
  },
  {
    slug: 'organise-pdf',
    name: 'Organise PDF',
    category: 'organize',
    description:
      'Visually reorder, duplicate, rotate, delete, insert blank pages, and mix pages across PDFs with drag-and-drop thumbnails.',
    seoTitle: 'Organise PDF Pages Online — Reorder, Delete & Duplicate Free | OpenPDF',
    seoDescription:
      'Rearrange PDF pages visually with drag-and-drop thumbnails. Delete unwanted pages, duplicate sections, and rotate individual pages 100% locally in your browser.',
    keywords: ['organise pdf', 'organize pdf pages', 'reorder pdf pages', 'rearrange pdf'],
    acceptedMimeTypes: [...PDF_MIME, ...IMAGE_MIMES],
    urlParams: ['?sample=1'],
    agentExample: `await window.openpdf.run('organise-pdf', { file: pdfBytes, pageOrder: [2, 1] })`,
    cliExample: 'imgpdf merge reordered1.pdf reordered2.pdf -o organised.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        pageOrder: {
          type: 'array',
          description: '1-based page numbers in desired output order (can repeat to duplicate or omit to delete).',
          items: { type: 'integer', minimum: 1 },
        },
        rotations: {
          type: 'object',
          description: 'Map of 0-based output page index to orthogonal rotation delta (90, 180, 270).',
        },
        outputName: { type: 'string', default: 'organised-document' },
      },
    },
    faqs: [
      {
        question: 'Can I reorder pages on a touchscreen phone or tablet?',
        answer:
          'Yes. Dedicated touch drag handles and quick move buttons make rearranging PDF pages smooth on Mobile Safari and Android.',
      },
      {
        question: 'Can I undo an accidental page deletion or reorder?',
        answer:
          'Yes. Use Undo/Redo (Ctrl/Cmd+Z or toolbar controls) to revert page deletions, rotations, and reorders.',
      },
    ],
  },
  {
    slug: 'jpg-to-pdf',
    name: 'JPG to PDF',
    category: 'convert',
    description:
      'Convert JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, and ICO images into clean, print-ready PDF documents.',
    seoTitle: 'JPG to PDF Converter Online — All Image Formats, Free & Private | OpenPDF',
    seoDescription:
      'Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, and ICO images to PDF in your browser. Custom A4/Letter/Fit page sizes, margins, EXIF auto-rotation, zero uploads.',
    keywords: ['jpg to pdf', 'jpeg to pdf', 'png to pdf', 'image to pdf converter', 'webp to pdf'],
    acceptedMimeTypes: IMAGE_MIMES,
    urlParams: ['?sample=1', '?pageSize=a4'],
    agentExample: `await window.openpdf.run('jpg-to-pdf', { images: [pngBytes], pageSize: 'a4' })`,
    cliExample: 'imgpdf img2pdf scan1.jpg scan2.png --page-size a4 -o scans.pdf',
    inputSchema: {
      type: 'object',
      required: ['images'],
      properties: {
        images: {
          type: 'array',
          minItems: 1,
          description: 'Image inputs in JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, or ICO format.',
          items: { type: 'string' },
        },
        pageSize: { type: 'string', enum: ['a4', 'letter', 'legal', 'fit'], default: 'a4' },
        orientation: { type: 'string', enum: ['auto', 'portrait', 'landscape'], default: 'auto' },
        marginPreset: { type: 'string', enum: ['none', 'small', 'medium', 'large'], default: 'small' },
        backgroundColor: { type: 'string', default: '#ffffff' },
        outputName: { type: 'string', default: 'images-to-pdf' },
      },
    },
    faqs: [
      {
        question: 'Which image formats can I convert to PDF besides JPG?',
        answer:
          'OpenPDF supports JPG/JPEG, PNG, WebP, GIF, BMP, multi-page TIFF, SVG, AVIF, and ICO — plus HEIC/HEIF on browsers with native HEIC codecs such as Safari.',
      },
      {
        question: 'Will camera photos appear sideways in the exported PDF?',
        answer:
          'No. OpenPDF reads JPEG EXIF orientation metadata and normalizes portrait and landscape photos automatically.',
      },
    ],
  },
  {
    slug: 'pdf-to-jpg',
    name: 'PDF to JPG',
    category: 'convert',
    description:
      'Render PDF pages into high-resolution JPG, PNG, WebP, or BMP images at 72, 150, or 300 DPI.',
    seoTitle: 'PDF to JPG Converter Online — High-DPI JPG, PNG, WebP & BMP | OpenPDF',
    seoDescription:
      'Convert PDF pages into crisp 300 DPI JPG, PNG, WebP, or BMP images locally in your browser. Export single images or download all pages as a ZIP archive.',
    keywords: ['pdf to jpg', 'pdf to png', 'pdf to image', 'pdf to webp', 'high dpi pdf to jpg'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?dpi=300', '?format=png'],
    agentExample: `await window.openpdf.run('pdf-to-jpg', { file: pdfBytes, dpi: 300, format: 'png' })`,
    cliExample: 'imgpdf pdf2img input.pdf --format png --dpi 300 -o ./pages/',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        format: { type: 'string', enum: ['jpg', 'jpeg', 'png', 'webp', 'bmp'], default: 'jpg' },
        dpi: { type: 'integer', enum: [72, 150, 300], default: 150 },
        quality: { type: 'number', minimum: 0.1, maximum: 1, default: 0.92 },
        ranges: { type: 'string', description: 'Optional 1-based page filter (e.g. "1-3").' },
        outputName: { type: 'string', default: 'pdf-pages' },
      },
    },
    faqs: [
      {
        question: 'What resolution (DPI) should I choose when converting PDF to JPG?',
        answer:
          'Use 150 DPI for crisp screen sharing, 300 DPI for print-quality images, or 72 DPI for lightweight previews.',
      },
      {
        question: 'Can I export to lossless PNG, WebP, or BMP instead of JPG?',
        answer:
          'Yes. Switch output format between JPG, PNG, WebP, and BMP before exporting individual files or a .zip archive.',
      },
    ],
  },
  {
    slug: 'compress-pdf',
    name: 'Compress PDF',
    category: 'optimize-security',
    description:
      'Shrink PDF file size with Extreme, Recommended, or Lossless object-stream compression right on your device.',
    seoTitle: 'Compress PDF Online — Free, No Upload & Unlimited | OpenPDF',
    seoDescription:
      'Reduce PDF file size for email and portal uploads with Lossless, Recommended, or Extreme compression. 100% local in-browser PDF compressor with zero uploads.',
    keywords: ['compress pdf', 'reduce pdf size', 'shrink pdf', 'optimize pdf'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?level=extreme'],
    agentExample: `await window.openpdf.run('compress-pdf', { file: pdfBytes, level: 'recommended' })`,
    cliExample: 'imgpdf info input.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        level: { type: 'string', enum: ['lossless', 'recommended', 'extreme'], default: 'recommended' },
        outputName: { type: 'string', default: 'compressed' },
      },
    },
    faqs: [
      {
        question: 'What is the difference between Lossless, Recommended, and Extreme compression?',
        answer:
          'Lossless compacts PDF cross-reference tables into object streams without changing pixels; Recommended (~130 DPI) balances crisp text and high savings; Extreme (~85 DPI) maximizes size reduction.',
      },
      {
        question: 'Could Recommended compression make a tiny text-only PDF larger?',
        answer:
          'No. OpenPDF compares against lossless output and automatically returns the smaller file.',
      },
    ],
  },
  {
    slug: 'unlock-pdf',
    name: 'Unlock PDF',
    category: 'optimize-security',
    description:
      'Remove PDF owner printing/copying restrictions or unlock password-protected PDFs you have the password for.',
    seoTitle: 'Unlock PDF Online — Remove PDF Password & Restrictions Locally | OpenPDF',
    seoDescription:
      'Unlock password-protected PDFs (using your password) or strip owner print/copy restrictions into a clean unencrypted PDF — 100% locally in your browser.',
    keywords: ['unlock pdf', 'remove pdf password', 'decrypt pdf', 'remove pdf restrictions'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1'],
    agentExample: `await window.openpdf.run('unlock-pdf', { file: pdfBytes, password: '' })`,
    cliExample: 'imgpdf info unlocked.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        password: { type: 'string', default: '', description: 'Optional user open password.' },
        outputName: { type: 'string', default: 'unlocked' },
      },
    },
    faqs: [
      {
        question: 'Can OpenPDF remove owner restrictions without a password?',
        answer:
          'Yes. PDFs that open without a user prompt but block printing or copying are unlocked automatically.',
      },
      {
        question: 'Is my PDF password ever sent over the internet?',
        answer:
          'Never. Decryption runs strictly in local browser memory via PDF.js and pdf-lib.',
      },
    ],
  },
  {
    slug: 'pdf-scanner',
    name: 'PDF Scanner',
    category: 'convert',
    description:
      'Scan paper documents with your phone or laptop camera and apply Magic Color or adaptive B&W document enhancement.',
    seoTitle: 'PDF Camera Scanner Online — Magic Color & B&W Filter in Browser | OpenPDF',
    seoDescription:
      'Turn phone camera photos into crisp scanned PDFs using adaptive B&W shadow removal, Magic Color enhancement, or Grayscale — 100% private in your browser.',
    keywords: ['pdf scanner', 'scan to pdf', 'camera to pdf', 'document scanner online'],
    acceptedMimeTypes: IMAGE_MIMES,
    urlParams: ['?sample=1', '?filter=bw-document'],
    agentExample: `await window.openpdf.run('pdf-scanner', { images: [photoPng], filter: 'bw-document' })`,
    cliExample: 'imgpdf img2pdf camera-photo.jpg --page-size a4 -o scanned.pdf',
    inputSchema: {
      type: 'object',
      required: ['images'],
      properties: {
        images: {
          type: 'array',
          minItems: 1,
          description: 'Camera or photo scan images to enhance and pack into a PDF.',
          items: { type: 'string' },
        },
        filter: {
          type: 'string',
          enum: ['bw-document', 'magic-color', 'grayscale', 'original'],
          default: 'bw-document',
        },
        outputName: { type: 'string', default: 'scanned-document' },
      },
    },
    faqs: [
      {
        question: 'How does the B&W Document filter remove uneven camera shadows?',
        answer:
          'OpenPDF uses an integral-image local adaptive threshold so desk shadows become pure white while text remains razor-sharp black.',
      },
      {
        question: 'When should I choose Magic Color?',
        answer:
          'Use Magic Color for colored stamps, signatures, highlights, or IDs to whiten paper while preserving vivid ink colors.',
      },
    ],
  },
  {
    slug: 'edit-pdf',
    name: 'Edit PDF',
    category: 'edit-sign',
    description:
      'Add text boxes, highlights, rectangles, ellipses, lines, freehand ink drawings, and image stamps onto any PDF page.',
    seoTitle: 'Edit PDF Online — Free Client-Side Text, Ink, Shapes & Stamps | OpenPDF',
    seoDescription:
      'Annotate and edit PDF pages directly in your browser. Inspect text blocks, add text callouts, whiteout boxes, highlights, shapes, freehand ink, and images with zero watermarks.',
    keywords: ['edit pdf', 'annotate pdf', 'add text to pdf', 'highlight pdf online'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1'],
    agentExample: `await window.openpdf.run('edit-pdf', { file: pdfBytes, annotations: [{ kind: 'text', pageIndex: 0, x: 0.1, y: 0.1, text: 'Approved', colorHex: '#dc2626' }] })`,
    cliExample: 'imgpdf stamp input.pdf --watermark "APPROVED" -o edited.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        annotations: {
          type: 'array',
          description: 'Normalized (0..1) text, highlighter, rectangle, ellipse, line, pen, or image annotations.',
          items: { type: 'object' },
        },
        replacements: {
          type: 'array',
          description: 'Optional find/replace pairs automatically matched against inspected PDF text blocks.',
          items: {
            type: 'object',
            required: ['find', 'replace'],
            properties: {
              find: { type: 'string' },
              replace: { type: 'string' },
            },
          },
        },
        outputName: { type: 'string', default: 'edited-document' },
      },
    },
    faqs: [
      {
        question: 'Will my annotations shift if I resize or zoom my browser?',
        answer:
          'No. Coordinates are normalized (0..1) relative to each page CropBox so placement stays exact at every zoom level.',
      },
      {
        question: 'Does Edit PDF add any watermark to my exported file?',
        answer:
          'Never. Exported PDFs are 100% watermark-free.',
      },
    ],
  },
  {
    slug: 'sign-pdf',
    name: 'Sign PDF',
    category: 'edit-sign',
    description:
      'Draw, type, or upload your signature and initials, add signer name and date stamps, and place them visually on any PDF page.',
    seoTitle: 'Sign PDF Online — Free Electronic Signature in Browser | OpenPDF',
    seoDescription:
      'Sign PDF contracts and forms privately in your browser. Draw smooth touch/mouse signatures, type cursive signatures, upload signature PNGs, add date stamps, and apply to one or all pages.',
    keywords: ['sign pdf', 'electronic signature pdf', 'add signature to pdf', 'sign pdf free'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1'],
    agentExample: `await window.openpdf.run('sign-pdf', { file: pdfBytes, signerName: 'Alex Rivera', dateText: '2026-11-29' })`,
    cliExample: 'imgpdf stamp contract.pdf --watermark "Signed: Alex Rivera" -o signed.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        signatures: {
          type: 'array',
          description: 'Signature placements with normalized x, y, width, height and pngBytes.',
          items: { type: 'object' },
        },
        signerName: { type: 'string', description: 'Typed signer name (renders signature stamp automatically if signatures omitted).' },
        dateText: { type: 'string', description: 'Optional date caption stamped under the signature.' },
        applyToAllPages: { type: 'boolean', default: false },
        outputName: { type: 'string', default: 'signed-document' },
      },
    },
    faqs: [
      {
        question: 'Is my signature ever uploaded or stored externally?',
        answer:
          'Never. Your drawn, typed, or uploaded signature stays strictly in local browser memory.',
      },
      {
        question: 'Can I apply initials across every page of a contract?',
        answer:
          'Yes. Enable "Apply to all pages" to stamp your initials or signature at the same spot on every page.',
      },
    ],
  },
  {
    slug: 'page-numbers',
    name: 'Add Page Numbers',
    category: 'edit-sign',
    description:
      'Stamp customizable header or footer page numbers (1, Page 1 of N, Roman numerals) with cover-page skipping.',
    seoTitle: 'Add Page Numbers to PDF Online — 6 Positions & Roman Numerals | OpenPDF',
    seoDescription:
      'Insert clean vector page numbers into any PDF. Choose 6 header/footer positions, "Page X of N" or Roman formats, custom font size, margins, and skip cover pages.',
    keywords: ['add page numbers to pdf', 'number pdf pages', 'pdf footer page numbers'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?position=bottom-right', '?format=page-n-of-total'],
    agentExample: `await window.openpdf.run('page-numbers', { file: pdfBytes, position: 'bottom-center', format: 'page-n-of-total' })`,
    cliExample: 'imgpdf stamp input.pdf --page-numbers bottom-center -o numbered.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        position: {
          type: 'string',
          enum: ['bottom-center', 'bottom-right', 'bottom-left', 'top-center', 'top-right', 'top-left'],
          default: 'bottom-center',
        },
        format: {
          type: 'string',
          enum: ['page-n-of-total', 'page-x-of-n', 'n-slash-total', 'page-n', 'n', 'roman-lower', 'roman-upper'],
          default: 'page-n-of-total',
        },
        startPage: { type: 'integer', minimum: 1, default: 1 },
        startNumber: { type: 'integer', minimum: 1, default: 1 },
        fontSize: { type: 'number', default: 11 },
        color: { type: 'string', default: '#1e293b' },
        outputName: { type: 'string', default: 'numbered-document' },
      },
    },
    faqs: [
      {
        question: 'Can I skip numbering on my cover page?',
        answer:
          'Yes. Set Start Page to 2 so page 1 stays clean while subsequent pages are numbered sequentially.',
      },
      {
        question: 'Do page numbers align inside cropped PDFs?',
        answer:
          'Yes. OpenPDF aligns headers and footers directly to each page visible CropBox.',
      },
    ],
  },
  {
    slug: 'watermark-pdf',
    name: 'Add Watermark',
    category: 'edit-sign',
    description:
      'Stamp translucent diagonal, corner, centered, or tiled mosaic text and logo image watermarks across PDF pages.',
    seoTitle: 'Add Watermark to PDF Online — Text, Logo & Tiled Mosaic | OpenPDF',
    seoDescription:
      'Stamp custom CONFIDENTIAL/DRAFT text or PNG/JPG logo watermarks onto PDF pages. Adjust opacity, rotation, 9-grid placement, or full-page tiled mosaic privately.',
    keywords: ['watermark pdf', 'add watermark to pdf', 'stamp confidential pdf', 'tile watermark pdf'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?watermark=CONFIDENTIAL', '?position=tiled', '?angle=35'],
    agentExample: `await window.openpdf.run('watermark-pdf', { file: pdfBytes, text: 'CONFIDENTIAL', placement: 'center', opacity: 0.24 })`,
    cliExample: 'imgpdf stamp input.pdf --watermark "CONFIDENTIAL" -o watermarked.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        text: { type: 'string', default: 'CONFIDENTIAL', description: 'Watermark text to stamp.' },
        imageBytes: { type: 'string', description: 'Optional PNG/JPG watermark logo (base64, data URL, or Uint8Array).' },
        placement: {
          type: 'string',
          enum: ['center', 'diagonal', 'tiled', 'tile', 'top-left', 'top-center', 'top-right', 'middle-left', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'],
          default: 'center',
        },
        opacity: { type: 'number', minimum: 0.05, maximum: 1, default: 0.24 },
        rotationDeg: { type: 'number', default: 35 },
        fontSize: { type: 'number', default: 44 },
        color: { type: 'string', default: '#dc2626' },
        outputName: { type: 'string', default: 'watermarked-document' },
      },
    },
    faqs: [
      {
        question: 'Can I tile a repeating watermark grid across the entire page?',
        answer:
          'Yes. Choose the "Tiled" placement to repeat text or logo watermarks in an angled mosaic across every page.',
      },
      {
        question: 'Can I upload a PNG logo as my watermark?',
        answer:
          'Yes. Both custom text and transparent PNG/JPG logo watermarks are supported.',
      },
    ],
  },
  {
    slug: 'crop-pdf',
    name: 'Crop PDF',
    category: 'organize',
    description:
      'Interactive visual crop box + percentage/point margin trim applied losslessly across all, odd, even, or current pages.',
    seoTitle: 'Crop PDF Online — Visual Margin Trim Without Rasterizing | OpenPDF',
    seoDescription:
      'Crop whitespace margins from PDF pages visually or numerically via lossless CropBox/MediaBox updates across all, odd, even, or selected pages.',
    keywords: ['crop pdf', 'trim pdf margins', 'cut pdf margins', 'resize pdf cropbox'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?margin=10'],
    agentExample: `await window.openpdf.run('crop-pdf', { file: pdfBytes, top: 8, right: 8, bottom: 8, left: 8, unit: 'percent' })`,
    cliExample: 'imgpdf info cropped.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        top: { type: 'number', minimum: 0, default: 8 },
        right: { type: 'number', minimum: 0, default: 8 },
        bottom: { type: 'number', minimum: 0, default: 8 },
        left: { type: 'number', minimum: 0, default: 8 },
        unit: { type: 'string', enum: ['percent', 'pt', 'mm', 'fraction'], default: 'percent' },
        targetPages: { type: 'string', enum: ['all', 'odd', 'even'], default: 'all' },
        outputName: { type: 'string', default: 'cropped-document' },
      },
    },
    faqs: [
      {
        question: 'Does cropping a PDF degrade vector text?',
        answer:
          'No. OpenPDF updates PDF CropBox and MediaBox geometry losslessly without rasterizing text.',
      },
      {
        question: 'Can I crop odd and even pages separately?',
        answer:
          'Yes. Target all, odd, even, or the currently viewed page.',
      },
    ],
  },
  {
    slug: 'rotate-pdf',
    name: 'Rotate PDF',
    category: 'organize',
    description:
      'Rotate all pages, even/odd pages, portrait/landscape pages, or individual pages by 90° or 180° losslessly.',
    seoTitle: 'Rotate PDF Online — Lossless Per-Page & Batch Portrait/Landscape | OpenPDF',
    seoDescription:
      'Rotate upside-down or sideways PDF pages by 90°, 180°, or 270° losslessly and save permanently. Filter by all, portrait, landscape, odd, or even pages.',
    keywords: ['rotate pdf', 'turn pdf sideways', 'flip pdf upside down'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?angle=90'],
    agentExample: `await window.openpdf.run('rotate-pdf', { file: pdfBytes, angle: 90, target: 'all' })`,
    cliExample: 'imgpdf rotate input.pdf --angle 90 -o rotated.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        angle: { type: 'integer', enum: [90, 180, 270, -90], default: 90 },
        target: { type: 'string', enum: ['all', 'even', 'odd', 'portrait', 'landscape'], default: 'all' },
        outputName: { type: 'string', default: 'rotated-document' },
      },
    },
    faqs: [
      {
        question: 'Is rotation saved permanently in the exported PDF?',
        answer:
          'Yes. Orthogonal /Rotate page attributes are saved directly into the output PDF.',
      },
      {
        question: 'Can I rotate only landscape pages in a mixed scan batch?',
        answer:
          'Yes. Target portrait or landscape pages specifically with one click.',
      },
    ],
  },
  {
    slug: 'html-to-pdf',
    name: 'HTML to PDF',
    category: 'convert',
    description:
      'Split HTML code editor + sandboxed live preview, built-in templates, and multi-page vector PDF export.',
    seoTitle: 'HTML to PDF Converter Online — Live Sandboxed Preview | OpenPDF',
    seoDescription:
      'Convert HTML code or .html files to multi-page A4 or Letter PDFs 100% client-side. Includes Invoice, Resume, and Report templates plus a sandboxed live preview.',
    keywords: ['html to pdf', 'convert html to pdf', 'html table to pdf'],
    acceptedMimeTypes: ['text/html', 'text/plain'],
    urlParams: ['?sample=1', '?pageSize=a4'],
    agentExample: `await window.openpdf.run('html-to-pdf', { html: '<h1>Invoice #104</h1><p>Paid in full.</p>', pageSize: 'a4' })`,
    cliExample: 'imgpdf info report.pdf',
    inputSchema: {
      type: 'object',
      required: ['html'],
      properties: {
        html: { type: 'string', description: 'HTML document or fragment string to render into vector PDF.' },
        pageSize: { type: 'string', enum: ['a4', 'letter'], default: 'a4' },
        orientation: { type: 'string', enum: ['portrait', 'landscape'], default: 'portrait' },
        marginPt: { type: 'number', default: 44 },
        title: { type: 'string' },
        outputName: { type: 'string', default: 'html-document' },
      },
    },
    faqs: [
      {
        question: 'Is text in HTML to PDF output selectable and searchable?',
        answer:
          'Yes. OpenPDF renders true vector PDF text, code blocks, lists, and bordered tables with automatic multi-page wrapping.',
      },
      {
        question: 'Is pasting untrusted HTML safe in OpenPDF?',
        answer:
          'Yes. The live preview strips active scripts/handlers and renders inside a strict sandbox="" iframe with script execution disabled.',
      },
    ],
  },
  {
    slug: 'redact-pdf',
    name: 'Redact PDF',
    category: 'optimize-security',
    description:
      'Search & 1-click PII Regex Redact (Email, Phone, SSN, Card) + visual redaction boxes with permanent bitmap flattening and metadata scrubbing.',
    seoTitle: 'Redact PDF Online — Permanent True Text-Destroying Redaction | OpenPDF',
    seoDescription:
      'Permanently redact sensitive text, emails, phones, SSNs, cards, and graphics in PDFs 100% client-side. Pixel-flattens redacted pages and scrubs metadata so text is unrecoverable.',
    keywords: ['redact pdf', 'black out pdf text permanently', 'remove sensitive info pdf'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1', '?search=CONFIDENTIAL'],
    agentExample: `await window.openpdf.run('redact-pdf', { file: pdfBytes, search: 'CONFIDENTIAL' })`,
    cliExample: 'imgpdf info redacted.pdf',
    inputSchema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', description: 'Source PDF document.' },
        search: { type: 'string', description: 'Literal or regex pattern to locate and irreversibly burn out.' },
        useRegex: { type: 'boolean', default: false },
        caseSensitive: { type: 'boolean', default: false },
        redactions: {
          type: 'array',
          description: 'Explicit normalized (0..1) redaction boxes { pageIndex, x, y, width, height }.',
          items: { type: 'object' },
        },
        dpi: { type: 'integer', default: 200 },
        outputName: { type: 'string', default: 'redacted-document' },
      },
    },
    faqs: [
      {
        question: 'Can hidden text be copied from underneath an OpenPDF redaction?',
        answer:
          'No. Redacted pages are flattened into sanitized pixel bitmaps with opaque fill burned over redaction boxes before encoding into a fresh metadata-scrubbed PDF.',
      },
      {
        question: 'What PII patterns can I auto-detect in one click?',
        answer:
          'Built-in 1-click chips scan all pages for Emails, Phone Numbers, SSNs, and Payment Card numbers.',
      },
    ],
  },
  {
    slug: 'compare-pdf',
    name: 'Compare PDF',
    category: 'edit-sign',
    description:
      'Compare two PDF versions side-by-side with visual magenta pixel-diff overlays, line-level text diffs, and downloadable Comparison Report PDFs.',
    seoTitle: 'Compare Two PDFs Online — Visual Pixel Diff & Text Diff | OpenPDF',
    seoDescription:
      'Compare Original PDF A and Revised PDF B side-by-side 100% client-side. Inspect magenta visual pixel highlights, green/red text diffs, similarity %, and export a Comparison Report PDF.',
    keywords: ['compare pdf', 'pdf diff', 'find differences between two pdfs'],
    acceptedMimeTypes: PDF_MIME,
    urlParams: ['?sample=1'],
    agentExample: `await window.openpdf.run('compare-pdf', { fileA: pdfBytesV1, fileB: pdfBytesV2 })`,
    cliExample: 'imgpdf info v1.pdf && imgpdf info v2.pdf',
    inputSchema: {
      type: 'object',
      required: ['fileA', 'fileB'],
      properties: {
        fileA: { type: 'string', description: 'Baseline PDF (Document A).' },
        fileB: { type: 'string', description: 'Revised PDF (Document B).' },
        outputName: { type: 'string', default: 'comparison-report' },
      },
    },
    faqs: [
      {
        question: 'Does Compare PDF detect both text changes and visual pixel diffs?',
        answer:
          'Yes. OpenPDF computes LCS line diffs per page and generates visual magenta pixel-change overlays.',
      },
      {
        question: 'Can I export a PDF summary report of all changes?',
        answer:
          'Yes. Download a multi-page Comparison Report PDF listing overall similarity and per-page additions and deletions.',
      },
    ],
  },
];

export const SEO_TOOL_SPECS = SEO_TOOL_CATALOG;

export const STATIC_INFO_PAGES = [
  {
    slug: 'docs',
    title: 'OpenPDF Documentation — Agent SDK, WebMCP, URL Deep-Links & Privacy Architecture',
    h1: 'OpenPDF Documentation & Agent Integration Reference',
    description:
      'Complete developer and AI agent documentation for OpenPDF: 17 client-side PDF tools, window.openpdf headless SDK, WebMCP registration, URL query deep-links, and deterministic data-agent-* selectors.',
    bodyParagraphs: [
      'OpenPDF is a 100% client-side PDF and image utility suite hosted statically at {{FULL_BASE}}. Every PDF merge, split, compression, password unlock, camera scan, annotation, signature, watermark, redaction, and comparison runs strictly inside local browser memory (WebAssembly + TypeScript) with zero server uploads.',
      'AI agents can integrate with OpenPDF at four levels: (1) reading token-efficient Markdown twins (/index.md, /<slug>/index.md, /llms.txt, /llms-full.txt) and JSON schemas (/agent-tools.json, /openapi.json); (2) invoking window.openpdf.run(toolSlug, params) or window.openpdf.inspectPdf(bytes) headlessly in browser memory; (3) discovering registered browser tools via WebMCP (document.modelContext / navigator.modelContext); or (4) automating deterministic [data-agent-*] controls and ?sample=1 URL deep-links in Playwright.',
    ],
  },
  {
    slug: 'developers',
    title: 'OpenPDF Developer Portal — Headless Browser SDK, WebMCP, OpenAPI & Python CLI',
    h1: 'OpenPDF Developer & AI Agent Portal',
    description:
      'Integrate OpenPDF via window.openpdf JavaScript SDK, WebMCP navigator.modelContext, OpenAPI 3.1 discovery endpoints, A2A agent card, or the companion Python CLI imgpdf.',
    bodyParagraphs: [
      'OpenPDF exposes a zero-auth, zero-rate-limit client-side execution engine in every browser tab alongside static machine-readable discovery artifacts (/openapi.json, /agent-tools.json, /.well-known/ard.json, /.well-known/ai-catalog.json, /.well-known/agent-card.json, /.well-known/api-catalog, /.well-known/agent-skills/index.json).',
      'For server-side batch scripts or CI pipelines without a browser, use the MIT-licensed Python CLI companion package (imgpdf / jpg2pdf) from https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter.',
    ],
  },
  {
    slug: 'about',
    title: 'About OpenPDF — Free, Open-Source, Zero-Upload PDF Tools',
    h1: 'About OpenPDF',
    description:
      'Why we built OpenPDF: 17 fast, private, paywall-free PDF and image tools that run 100% on your own device with zero server uploads.',
    bodyParagraphs: [
      'Most online PDF utilities upload confidential contracts, tax forms, and ID scans to remote cloud servers while locking basic tasks behind daily caps, ads, or subscriptions.',
      'OpenPDF solves this permanently by executing all 17 PDF and image workflows 100% locally inside your browser on Desktop and Mobile Safari — completely free forever, open-source on GitHub, with zero accounts, zero ads, and zero watermarks.',
    ],
  },
  {
    slug: 'privacy',
    title: 'OpenPDF Privacy Policy — Zero Server Uploads, Zero Cookies, Zero Tracking',
    h1: 'OpenPDF Privacy Guarantee & Zero-Upload Architecture',
    description:
      'OpenPDF never uploads your files, passwords, or signatures. Zero cookies, zero analytics trackers, and 100% local in-browser processing.',
    bodyParagraphs: [
      'Zero File Uploads: Document bytes, PDF passwords, redactions, and signatures never leave your device. All processing happens in local browser RAM using pdf-lib, PDF.js Web Workers, and typed-array codecs.',
      'Zero Tracking or Cookies: OpenPDF sets zero tracking cookies, loads zero third-party ad or analytics scripts, and requires no user accounts or email addresses.',
    ],
  },
  {
    slug: 'contact',
    title: 'Contact OpenPDF — Open-Source Support, Security & Feedback',
    h1: 'Contact & Open-Source Support',
    description:
      'Report bugs, request features, or review security disclosures for OpenPDF via GitHub Issues and /.well-known/security.txt.',
    bodyParagraphs: [
      'OpenPDF is maintained openly at https://github.com/Bennyhwanggggg/JPG-To-PDF-Converter. Open an issue or pull request on GitHub for bug reports, feature requests, or agent integration feedback.',
      'For security disclosures, consult {{FULL_BASE}}.well-known/security.txt or report directly via GitHub Security Advisories.',
    ],
  },
];

function resolveInfoPageParagraphs(infoPage, fullBase = CANONICAL_SITE_URL) {
  return infoPage.bodyParagraphs.map((p) => String(p).replace(/\{\{FULL_BASE\}\}/g, fullBase));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeYamlDoubleQuoted(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function normalizeBasePath(basePath = DEFAULT_BASE_PATH) {
  const raw = String(basePath || '/').trim();
  if (!raw || raw === '.' || raw === './') return '/';
  let normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (!normalized.endsWith('/')) normalized += '/';
  return normalized.replace(/\/{2,}/g, '/');
}

export function normalizeOrigin(siteOrigin = DEFAULT_SITE_ORIGIN) {
  return String(siteOrigin || DEFAULT_SITE_ORIGIN).trim().replace(/\/+$/, '');
}

export function detectViteBasePath(indexHtml, envBasePath = process.env.VITE_BASE_PATH) {
  if (envBasePath && envBasePath.startsWith('/')) {
    return envBasePath.endsWith('/') ? envBasePath : `${envBasePath}/`;
  }
  const match = String(indexHtml || '').match(/(?:src|href)="(\/[^"]*?)assets\//);
  if (match && match[1]) {
    return match[1].endsWith('/') ? match[1] : `${match[1]}/`;
  }
  return DEFAULT_BASE_PATH;
}

function rewriteAssetRefsToPrefix(html, prefix) {
  return String(html || '').replace(
    /\b(href|src)="(?:\.\/|\/)((?:assets\/|favicon|og-|apple-touch-icon|manifest\.webmanifest|[^"]*\.webmanifest)[^"]*)"/g,
    (_full, attr, rest) => {
      if (prefix !== './' && prefix !== '../' && `/${rest}`.startsWith(prefix)) {
        return `${attr}="/${rest}"`;
      }
      return `${attr}="${prefix}${rest}"`;
    },
  );
}

export function rewriteRootAssetUrls(html, basePath = './') {
  if (!basePath || basePath === './') {
    return html;
  }
  const normalizedBase = basePath.endsWith('/') ? basePath : `${basePath}/`;
  return rewriteAssetRefsToPrefix(html, normalizedBase);
}

export function rewriteRelativeSubdirAssetUrls(html) {
  return String(html || '').replace(/\b(src|href)=("|\')\.\/(?!\/)/g, '$1=$2../');
}

export function rewriteRelativeAssetUrlsForSubdir(html, basePath = './') {
  const prefix =
    basePath && basePath !== './' && basePath.startsWith('/')
      ? basePath.endsWith('/')
        ? basePath
        : `${basePath}/`
      : '../';

  if (prefix === '../') {
    return html.replace(
      /\b(href|src)="\.\/((?:assets\/|favicon|og-|apple-touch-icon|manifest\.webmanifest|[^"]*\.webmanifest)[^"]*)"/g,
      `$1="${prefix}$2"`,
    );
  }
  return rewriteAssetRefsToPrefix(html, prefix);
}

function stripExistingSeoHeadTags(headHtml) {
  return headHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(
      /<meta\s+[^>]*name=["'](?:description|keywords|robots|viewport|is-agentic-site-type|apple-mobile-web-app-title|apple-mobile-web-app-capable|mobile-web-app-capable|apple-mobile-web-app-status-bar-style|twitter:[^"']+)["'][^>]*>\s*/gi,
      '',
    )
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>\s*/gi, '')
    .replace(
      /<link\s+[^>]*rel=["'](?:canonical|alternate|describedby|service-desc|service-doc|icon|apple-touch-icon|manifest)["'][^>]*>\s*/gi,
      '',
    )
    .replace(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\s+[^>]*id=["']openpdf-initial-tool["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

function injectIntoRootElement(html, innerMarkup) {
  const srOnlyStyle =
    'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0';
  const wrapped = `<!-- OPENPDF_PRERENDER_START -->\n      <div data-seo-prerender style="${srOnlyStyle}">\n${innerMarkup}\n      </div>\n      <!-- OPENPDF_PRERENDER_END -->`;
  if (/<!-- OPENPDF_PRERENDER_START -->[\s\S]*?<!-- OPENPDF_PRERENDER_END -->/.test(html)) {
    return html.replace(
      /<!-- OPENPDF_PRERENDER_START -->[\s\S]*?<!-- OPENPDF_PRERENDER_END -->/,
      wrapped,
    );
  }
  if (/<div\s+id=["']root["'][^>]*>\s*<\/div>/i.test(html)) {
    return html.replace(
      /(<div\s+id=["']root["'][^>]*>)\s*(<\/div>)/i,
      `$1\n      ${wrapped}\n    $2`,
    );
  }
  return html;
}

function buildJsonLdGraph({ tool, infoPage, canonicalUrl, homeUrl, siteOrigin, canonicalBasePath }) {
  const fullBaseUrl = `${siteOrigin}${canonicalBasePath}`;
  const orgNode = {
    '@type': 'Organization',
    name: 'OpenPDF',
    url: homeUrl,
    description: HOME_PAGE_SEO.description,
    logo: `${fullBaseUrl}favicon.svg`,
    sameAs: [GITHUB_REPO_URL, homeUrl],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'technical support',
      url: `${fullBaseUrl}contact/`,
      availableLanguage: ['English'],
    },
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Sydney',
      addressCountry: 'AU',
    },
  };

  if (infoPage) {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        orgNode,
        {
          '@type': 'WebPage',
          name: infoPage.title,
          url: canonicalUrl,
          description: infoPage.description,
          isPartOf: { '@type': 'WebSite', name: 'OpenPDF', url: homeUrl },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'OpenPDF', item: homeUrl },
            { '@type': 'ListItem', position: 2, name: infoPage.h1, item: canonicalUrl },
          ],
        },
      ],
    };
  }

  const keywordsList = tool
    ? tool.keywords
    : [
        'OpenPDF',
        'free online PDF tools',
        'merge PDF',
        'split PDF',
        'compress PDF',
        'JPG to PDF',
        'PDF to JPG',
        'sign PDF',
        'redact PDF',
        'client-side PDF SDK',
        'WebMCP PDF',
      ];

  const webAppNode = {
    '@type': 'WebApplication',
    name: tool ? `${tool.name} — OpenPDF` : 'OpenPDF — Free Online PDF Tools',
    url: canonicalUrl,
    description: tool ? tool.seoDescription : HOME_PAGE_SEO.description,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'PDF & Document Processing',
    operatingSystem: 'Any (Web Browser — Desktop, iOS Safari, Android)',
    browserRequirements: 'Requires HTML5 Canvas, ES2022, and Web Workers',
    softwareVersion: OPENPDF_VERSION,
    isAccessibleForFree: true,
    keywords: keywordsList.join(', '),
    knowsAbout: keywordsList,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
    },
    featureList: [
      '100% Free Forever',
      'Unlimited Files & Pages',
      'No Sign-Ups',
      'No Ads',
      'No Watermarks Added Behind Your Back',
      '100% Client-Side In-Browser Processing',
      'Zero Server Uploads',
      'window.openpdf Headless JavaScript Agent SDK & WebMCP',
    ],
  };

  const faqs = tool ? tool.faqs : HOME_PAGE_SEO.faqs;
  const faqNode = {
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer,
      },
    })),
  };

  const graph = [webAppNode, orgNode, faqNode];

  if (tool) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'OpenPDF', item: homeUrl },
        { '@type': 'ListItem', position: 2, name: tool.name, item: canonicalUrl },
      ],
    });
  } else {
    graph.push({
      '@type': 'ItemList',
      name: 'All 17 Free Client-Side OpenPDF Tools',
      numberOfItems: SEO_TOOL_CATALOG.length,
      itemListElement: SEO_TOOL_CATALOG.map((item, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: item.name,
        url: `${fullBaseUrl}${item.slug}/`,
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildSemanticRootHtml({
  tool,
  infoPage,
  siteOrigin,
  assetBasePath,
  canonicalBasePath,
  isSubdirRoute,
  isNotFound = false,
}) {
  const origin = normalizeOrigin(siteOrigin);
  const fullBase = `${origin}${canonicalBasePath}`;
  const isRelative = !assetBasePath || assetBasePath === './';
  const navBase = isRelative ? (isSubdirRoute ? '../' : './') : normalizeBasePath(assetBasePath);

  const toolLinksHtml = SEO_TOOL_CATALOG.map(
    (item) =>
      `<li><a href="${escapeHtml(`${navBase}${item.slug}/`)}" data-agent-tool="${escapeHtml(item.slug)}"><strong>${escapeHtml(item.name)}</strong></a> — ${escapeHtml(item.description)}</li>`,
  ).join('\n            ');

  const headerHtml = `<header>
        <nav aria-label="OpenPDF Primary Navigation">
          <a href="${escapeHtml(navBase)}"><strong>OpenPDF</strong></a>
          <a href="${escapeHtml(`${navBase}merge-pdf/`)}">Merge PDF</a>
          <a href="${escapeHtml(`${navBase}compress-pdf/`)}">Compress PDF</a>
          <a href="${escapeHtml(`${navBase}sign-pdf/`)}">Sign PDF</a>
          <a href="${escapeHtml(`${navBase}redact-pdf/`)}">Redact PDF</a>
          <a href="${escapeHtml(`${navBase}docs/`)}">API &amp; Agent Docs</a>
          <a href="${escapeHtml(`${navBase}developers/`)}">Developers</a>
        </nav>
      </header>`;

  const footerHtml = `<nav aria-label="Trust, Documentation &amp; Agent Discovery">
          <a href="${escapeHtml(`${navBase}about/`)}">About</a>
          <a href="${escapeHtml(`${navBase}privacy/`)}">Privacy</a>
          <a href="${escapeHtml(`${navBase}contact/`)}">Contact</a>
          <a href="${escapeHtml(`${navBase}docs/`)}">Docs</a>
          <a href="${escapeHtml(`${navBase}developers/`)}">Developers</a>
          <a href="${escapeHtml(`${navBase}pricing.md`)}">Pricing ($0 Free)</a>
          <a href="${escapeHtml(`${navBase}llms.txt`)}">llms.txt</a>
          <a href="${escapeHtml(`${navBase}llms-full.txt`)}">llms-full.txt</a>
          <a href="${escapeHtml(`${navBase}agent-tools.json`)}">agent-tools.json</a>
          <a href="${escapeHtml(`${navBase}openapi.json`)}">openapi.json</a>
          <a href="${escapeHtml(GITHUB_REPO_URL)}">GitHub Source</a>
          <p>OpenPDF v${escapeHtml(OPENPDF_VERSION)} — 100% Free Forever, Zero Server Uploads, Client-Side Browser Execution at ${escapeHtml(fullBase)}</p>
        </nav>`;

  if (isNotFound) {
    return `${headerHtml}
      <main id="main-content">
        <h1>404 — Page or PDF Tool Route Not Found</h1>
        <p>The requested URL does not match a pre-rendered OpenPDF route. AI agents and developers can discover all valid endpoints via <a href="${escapeHtml(`${navBase}llms.txt`)}">${escapeHtml(`${fullBase}llms.txt`)}</a>, <a href="${escapeHtml(`${navBase}sitemap.xml`)}">${escapeHtml(`${fullBase}sitemap.xml`)}</a>, <a href="${escapeHtml(`${navBase}agent-tools.json`)}">${escapeHtml(`${fullBase}agent-tools.json`)}</a>, or <a href="${escapeHtml(`${navBase}openapi.json`)}">${escapeHtml(`${fullBase}openapi.json`)}</a>.</p>
        <section aria-label="Available OpenPDF Tools">
          <h2>Available Client-Side PDF Tools</h2>
          <ul>
            ${toolLinksHtml}
          </ul>
        </section>
      </main>
      ${footerHtml}`;
  }

  if (infoPage) {
    const paragraphsHtml = resolveInfoPageParagraphs(infoPage, fullBase)
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('\n          ');
    return `${headerHtml}
      <main id="main-content">
        <article>
          <h1>${escapeHtml(infoPage.h1)}</h1>
          ${paragraphsHtml}
          <h2>Machine-Readable Agent Discovery Endpoints</h2>
          <ul>
            <li><a href="${escapeHtml(`${navBase}llms.txt`)}">${escapeHtml(`${fullBase}llms.txt`)}</a> — Structured LLM index</li>
            <li><a href="${escapeHtml(`${navBase}llms-full.txt`)}">${escapeHtml(`${fullBase}llms-full.txt`)}</a> — Complete 17-tool specification &amp; SDK manual</li>
            <li><a href="${escapeHtml(`${navBase}agent-tools.json`)}">${escapeHtml(`${fullBase}agent-tools.json`)}</a> — JSON Schema tool catalog for window.openpdf &amp; WebMCP</li>
            <li><a href="${escapeHtml(`${navBase}openapi.json`)}">${escapeHtml(`${fullBase}openapi.json`)}</a> — OpenAPI 3.1.0 discovery contract</li>
            <li><a href="${escapeHtml(`${navBase}.well-known/ard.json`)}">${escapeHtml(`${fullBase}.well-known/ard.json`)}</a> — Agentic Resource Discovery (ARD) catalog</li>
            <li><a href="${escapeHtml(`${navBase}.well-known/agent-card.json`)}">${escapeHtml(`${fullBase}.well-known/agent-card.json`)}</a> — A2A Agent Card</li>
            <li><a href="${escapeHtml(`${navBase}.well-known/agent-skills/index.json`)}">${escapeHtml(`${fullBase}.well-known/agent-skills/index.json`)}</a> — Agent Skills v0.2.0 SHA-256 index</li>
          </ul>
        </article>
        <section aria-label="All 17 Free OpenPDF Tools">
          <h2>All 17 Free Client-Side OpenPDF Tools</h2>
          <ul>
            ${toolLinksHtml}
          </ul>
        </section>
      </main>
      ${footerHtml}`;
  }

  const heading = tool ? `${tool.name} — Free Private Browser PDF Tool` : HOME_PAGE_SEO.h1;
  const summary = tool ? tool.seoDescription : HOME_PAGE_SEO.description;
  const faqs = tool ? tool.faqs : HOME_PAGE_SEO.faqs;
  const mdTwinHref = tool ? `${navBase}${tool.slug}/index.md` : `${navBase}index.md`;
  const mdTwinCanonical = tool
    ? `${fullBase}${tool.slug}/index.md`
    : `${fullBase}index.md`;
  const sampleDeepLink = tool
    ? `${fullBase}${tool.slug}/${tool.urlParams[0] || '?sample=1'}`
    : `${fullBase}compress-pdf/?sample=1&level=recommended`;
  const sdkSnippet = tool
    ? tool.agentExample
    : `const tools = window.openpdf.listTools();\nconst res = await window.openpdf.run('compress-pdf', { file: pdfBytes, level: 'recommended' });`;
  const acceptedList = tool
    ? tool.acceptedMimeTypes.join(', ')
    : 'application/pdf, image/jpeg, image/png, image/webp, image/tiff, image/svg+xml, image/bmp, image/gif, image/avif, image/x-icon, text/html';

  const faqHtml = faqs
    .map(
      (f) =>
        `<details><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`,
    )
    .join('\n          ');

  const toolParamsSection = tool
    ? `<section aria-label="Tool Parameters and Agent Automation">
          <h2>Supported Inputs, URL Deep-Links &amp; Headless Agent SDK</h2>
          <p><strong>Accepted MIME Types:</strong> <code>${escapeHtml(acceptedList)}</code></p>
          <p><strong>Instant Sample Deep-Link:</strong> <a href="${escapeHtml(`${navBase}${tool.slug}/?sample=1`)}">${escapeHtml(sampleDeepLink)}</a></p>
          <p><strong>Markdown Twin Documentation:</strong> <a href="${escapeHtml(mdTwinHref)}">${escapeHtml(mdTwinCanonical)}</a></p>
          <h3>In-Browser JavaScript Agent SDK (<code>window.openpdf</code>)</h3>
          <pre><code>${escapeHtml(sdkSnippet)}</code></pre>
          <h3>Companion Python CLI (<code>imgpdf</code>)</h3>
          <pre><code>${escapeHtml(tool.cliExample)}</code></pre>
        </section>`
    : `<section aria-label="AI Agent SDK and Automation">
          <h2>Built for Humans &amp; AI Agents (<code>window.openpdf</code> + WebMCP)</h2>
          <p>OpenPDF exposes all 17 client-side PDF engines programmatically via <code>window.openpdf</code>, WebMCP (<code>document.modelContext</code> &amp; <code>navigator.modelContext</code>), deterministic <code>data-agent-*</code> DOM attributes, URL query pre-configuration (<code>?sample=1</code>, <code>?mode=agent</code>), and Markdown twins (<a href="${escapeHtml(mdTwinHref)}">${escapeHtml(mdTwinCanonical)}</a>).</p>
          <pre><code>${escapeHtml(sdkSnippet)}</code></pre>
        </section>`;

  return `${headerHtml}
      <main id="main-content" data-agent-workspace="openpdf" data-agent-tool="${escapeHtml(tool ? tool.slug : 'hub')}" data-agent-status="idle">
        <section aria-label="Tool Overview">
          <h1>${escapeHtml(heading)}</h1>
          <p>${escapeHtml(summary)}</p>
          <ul>
            <li><strong>100% Free Forever</strong> — Unlimited Files &amp; Pages, $0 with no paid tiers</li>
            <li><strong>No Sign-Ups &amp; No Ads</strong> — Zero watermarks added behind your back</li>
            <li><strong>100% Client-Side In-Browser Processing</strong> — Zero server uploads; files never leave your device</li>
          </ul>
        </section>
        ${toolParamsSection}
        <section aria-label="All 17 Free OpenPDF Tools">
          <h2>All 17 Free Client-Side PDF Tools</h2>
          <ul>
            ${toolLinksHtml}
          </ul>
        </section>
        <section aria-label="Frequently Asked Questions">
          <h2>Frequently Asked Questions</h2>
          ${faqHtml}
        </section>
      </main>
      ${footerHtml}`;
}

function injectSeoIntoHtmlTemplate(
  rawTemplateHtml,
  {
    tool = null,
    infoPage = null,
    siteOrigin,
    assetBasePath,
    canonicalBasePath,
    isSubdirRoute,
    isNotFound = false,
  },
) {
  let html = isSubdirRoute
    ? rewriteRelativeAssetUrlsForSubdir(rawTemplateHtml, assetBasePath)
    : rewriteRootAssetUrls(rawTemplateHtml, assetBasePath);

  const assetPrefix =
    !assetBasePath || assetBasePath === './'
      ? isSubdirRoute
        ? '../'
        : './'
      : normalizeBasePath(assetBasePath);

  const title = isNotFound
    ? '404 Page Not Found — OpenPDF Discovery & Tool Directory'
    : infoPage
      ? infoPage.title
      : tool
        ? tool.seoTitle
        : HOME_PAGE_SEO.title;
  const description = isNotFound
    ? 'Route not found on OpenPDF. Discover all 17 client-side PDF tools via /llms.txt, /agent-tools.json, or the OpenPDF home hub.'
    : infoPage
      ? infoPage.description
      : tool
        ? tool.seoDescription
        : HOME_PAGE_SEO.description;
  const keywords = tool
    ? tool.keywords.join(', ')
    : 'openpdf, free pdf tools, merge pdf, split pdf, compress pdf, jpg to pdf, pdf to jpg, edit pdf, sign pdf, redact pdf, client-side pdf, webmcp';

  const homeUrl = `${siteOrigin}${canonicalBasePath}`;
  const routeSuffix = infoPage ? `${infoPage.slug}/` : tool ? `${tool.slug}/` : '';
  const canonicalUrl = `${siteOrigin}${canonicalBasePath}${routeSuffix}`;
  const markdownTwinUrl = `${siteOrigin}${canonicalBasePath}${routeSuffix}index.md`;
  const llmsTxtUrl = `${siteOrigin}${canonicalBasePath}llms.txt`;
  const openApiUrl = `${siteOrigin}${canonicalBasePath}openapi.json`;
  const docsUrl = `${siteOrigin}${canonicalBasePath}docs/`;
  const ogImageUrl = `${siteOrigin}${canonicalBasePath}og-openpdf.svg`;

  const jsonLd = buildJsonLdGraph({
    tool,
    infoPage,
    canonicalUrl,
    homeUrl,
    siteOrigin,
    canonicalBasePath,
  });
  const jsonLdScript = `<script id="openpdf-jsonld" type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;
  const initialToolScript = tool
    ? `\n    <script id="openpdf-initial-tool">window.__OPENPDF_INITIAL_TOOL__ = ${JSON.stringify(tool.slug)};</script>`
    : `\n    <script id="openpdf-initial-tool">window.__OPENPDF_INITIAL_TOOL__ = null;</script>`;

  const robotsContent = isNotFound
    ? 'noindex, follow'
    : 'index, follow, max-image-preview:large, max-snippet:-1';

  const headLines = [
    `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`,
    `<meta name="is-agentic-site-type" content="app" />`,
    `<meta name="apple-mobile-web-app-title" content="OpenPDF" />`,
    `<meta name="apple-mobile-web-app-capable" content="yes" />`,
    `<meta name="mobile-web-app-capable" content="yes" />`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`,
    `<meta name="robots" content="${robotsContent}" />`,
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="keywords" content="${escapeHtml(keywords)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<link rel="alternate" type="text/markdown" href="${escapeHtml(markdownTwinUrl)}" title="Markdown representation" />`,
    `<link rel="describedby" type="text/plain" href="${escapeHtml(llmsTxtUrl)}" title="LLMs.txt agent guide" />`,
    `<link rel="service-desc" type="application/vnd.oai.openapi+json" href="${escapeHtml(openApiUrl)}" />`,
    `<link rel="service-doc" type="text/html" href="${escapeHtml(docsUrl)}" />`,
    `<link rel="icon" type="image/svg+xml" href="${escapeHtml(`${assetPrefix}favicon.svg`)}" />`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(`${assetPrefix}apple-touch-icon.png`)}" />`,
    `<link rel="manifest" href="${escapeHtml(`${assetPrefix}manifest.webmanifest`)}" />`,
  ];
  headLines.push(
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="OpenPDF" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
    `<meta property="og:image:alt" content="OpenPDF — 17 Free Client-Side PDF Tools" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />`,
    jsonLdScript + initialToolScript,
  );
  const headBlock = headLines.join('\n    ');

  const headCloseIdx = html.search(/<\/head>/i);
  if (headCloseIdx >= 0) {
    const headStartIdx = html.search(/<head[^>]*>/i);
    if (headStartIdx >= 0) {
      const openTagMatch = html.slice(headStartIdx).match(/^<head[^>]*>/i);
      const headInnerStart = headStartIdx + (openTagMatch ? openTagMatch[0].length : 6);
      const cleanedHeadInner = stripExistingSeoHeadTags(html.slice(headInnerStart, headCloseIdx));
      html =
        html.slice(0, headInnerStart) +
        '\n    ' +
        headBlock +
        '\n' +
        cleanedHeadInner +
        html.slice(headCloseIdx);
    } else {
      html = html.slice(0, headCloseIdx) + '\n    ' + headBlock + '\n  ' + html.slice(headCloseIdx);
    }
  }

  const semanticRootInner = buildSemanticRootHtml({
    tool,
    infoPage,
    siteOrigin,
    assetBasePath,
    canonicalBasePath,
    isSubdirRoute,
    isNotFound,
  });
  html = injectIntoRootElement(html, semanticRootInner);

  return html;
}

export function buildHomeMarkdownTwin(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  updatedDate = '2026-11-29',
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  const toolRows = SEO_TOOL_CATALOG.map(
    (t) =>
      `- [${t.name}](${fullBase}${t.slug}/index.md) (\`${fullBase}${t.slug}/\`) — ${t.description}`,
  ).join('\n');

  const faqLines = HOME_PAGE_SEO.faqs
    .map((f) => `### ${f.question}\n\n${f.answer}`)
    .join('\n\n');

  return `---
title: "${escapeYamlDoubleQuoted(HOME_PAGE_SEO.title)}"
description: "${escapeYamlDoubleQuoted(HOME_PAGE_SEO.description)}"
url: "${fullBase}"
canonical: "${fullBase}"
last-updated: "${updatedDate}"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
version: "${OPENPDF_VERSION}"
updated: "${updatedDate}"
---

# ${HOME_PAGE_SEO.h1}

> ${HOME_PAGE_SEO.description}

## Core Privacy & Zero-Paywall Guarantees

- **100% Free Forever** — \`$0\` across every tool with no paid tiers, subscriptions, or API keys.
- **Unlimited Files & Pages** — No daily task caps, hourly throttles, or artificial file-size locks.
- **No Sign-Ups & No Ads** — Zero registration walls, zero ad scripts, and zero hidden watermarks.
- **100% Client-Side Execution** — Every PDF and image operation runs inside local browser memory (\`pdf-lib\`, \`pdfjs-dist\`, Web Workers). Zero document bytes are ever uploaded to any server.

## Quickstart for AI Agents (\`window.openpdf\` + WebMCP)

Open \`${fullBase}\` in any headless or interactive browser (Playwright, Puppeteer, Browser-Use, or WebMCP host) and invoke \`window.openpdf\`:

\`\`\`javascript
const tools = window.openpdf.listTools();
const layout = await window.openpdf.inspectPdf(pdfBytes);
const compressed = await window.openpdf.run('compress-pdf', {
  file: pdfBytes,
  level: 'recommended',
});
\`\`\`

## All 17 Client-Side PDF Tools

${toolRows}

## Machine-Readable Discovery Files

- [LLMs Summary (\`llms.txt\`)](${fullBase}llms.txt)
- [LLMs Full Reference (\`llms-full.txt\`)](${fullBase}llms-full.txt)
- [Tool JSON Schemas (\`agent-tools.json\`)](${fullBase}agent-tools.json)
- [OpenAPI 3.1 Specification (\`openapi.json\`)](${fullBase}openapi.json)
- [ARD Discovery (\`/.well-known/ard.json\`)](${fullBase}.well-known/ard.json)
- [A2A Agent Card (\`/.well-known/agent-card.json\`)](${fullBase}.well-known/agent-card.json)
- [Agent Skills Index (\`/.well-known/agent-skills/index.json\`)](${fullBase}.well-known/agent-skills/index.json)

## Frequently Asked Questions

${faqLines}
`;
}

export function buildToolMarkdownTwin(
  tool,
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  updatedDate = '2026-11-29',
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;
  const canonicalUrl = `${fullBase}${tool.slug}/`;
  const faqSection = tool.faqs
    .map((f) => `### ${f.question}\n\n${f.answer}`)
    .join('\n\n');

  return `---
title: "${escapeYamlDoubleQuoted(tool.seoTitle)}"
description: "${escapeYamlDoubleQuoted(tool.seoDescription)}"
url: "${canonicalUrl}"
canonical: "${canonicalUrl}"
last-updated: "${updatedDate}"
tool: "${tool.slug}"
category: "${tool.category}"
site_type: "app"
execution: "client-side-browser"
price_usd: 0
updated: "${updatedDate}"
---

# ${tool.name} — OpenPDF

> ${tool.seoDescription}

- **Live Workspace:** [${canonicalUrl}](${canonicalUrl})
- **1-Click Sample Deep-Link:** [${canonicalUrl}?sample=1](${canonicalUrl}?sample=1)
- **Accepted MIME Types:** \`${tool.acceptedMimeTypes.join('`, `')}\`
- **Supported URL Query Params:** \`${tool.urlParams.join('`, `')}\`
- **Execution Model:** 100% client-side in-browser (\`window.openpdf.run('${tool.slug}', params)\` & WebMCP \`document.modelContext\` / \`navigator.modelContext\`). Zero server uploads.

## Headless In-Browser SDK Usage (\`window.openpdf\`)

\`\`\`javascript
const result = ${tool.agentExample};
if (result.ok) {
  console.log(result.filename, result.mimeType, result.sizeBytes, result.details);
}
\`\`\`

## Input JSON Schema

\`\`\`json
${JSON.stringify(tool.inputSchema, null, 2)}
\`\`\`

## Playwright Deterministic UI Automation

\`\`\`javascript
await page.goto('${canonicalUrl}?sample=1');
await page.locator('[data-agent-action="export"]').first().click();
\`\`\`

## Companion Python CLI (\`imgpdf\`)

\`\`\`bash
${tool.cliExample}
\`\`\`

## Frequently Asked Questions

${faqSection}
`;
}

export function buildInfoMarkdownTwin(
  infoPage,
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  updatedDate = '2026-11-29',
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;
  const canonicalUrl = `${fullBase}${infoPage.slug}/`;

  return `---
title: "${escapeYamlDoubleQuoted(infoPage.title)}"
description: "${escapeYamlDoubleQuoted(infoPage.description)}"
url: "${canonicalUrl}"
canonical: "${canonicalUrl}"
last-updated: "${updatedDate}"
site_type: "app"
updated: "${updatedDate}"
---

# ${infoPage.h1}

${resolveInfoPageParagraphs(infoPage, fullBase).join('\n\n')}

## Key Links

- [OpenPDF Home](${fullBase})
- [LLMs Index (\`llms.txt\`)](${fullBase}llms.txt)
- [Full Agent Specification (\`llms-full.txt\`)](${fullBase}llms-full.txt)
- [Tool Schemas (\`agent-tools.json\`)](${fullBase}agent-tools.json)
- [OpenAPI 3.1 Specification (\`openapi.json\`)](${fullBase}openapi.json)
- [GitHub Repository](${GITHUB_REPO_URL})
`;
}

export function buildLlmsTxt(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  const toolBullets = SEO_TOOL_CATALOG.map(
    (t) => `- [${t.name}](${fullBase}${t.slug}/index.md): ${t.description}`,
  ).join('\n');

  return `# OpenPDF

> OpenPDF is a 100% free, client-side in-browser PDF and image studio at ${fullBase} providing 17 privacy-first PDF tools, the headless \`window.openpdf\` JavaScript Agent SDK, WebMCP (\`document.modelContext\` & \`navigator.modelContext\`) tool registration, deterministic \`data-agent-*\` DOM selectors, URL deep-link query pre-configuration, and the companion Python CLI \`imgpdf\` — with zero server uploads, no sign-ups, no ads, and no watermarks.

## When to use OpenPDF

Use OpenPDF whenever an agent or user needs to merge, split, organise, convert (JPG/PNG/WebP/TIFF/SVG/AVIF/BMP/GIF/ICO/HTML <-> PDF), compress, unlock, camera-scan, edit, sign, number, watermark, crop, rotate, permanently redact, or compare PDFs — especially confidential documents that must never be uploaded to third-party servers. Do not use OpenPDF for Word \`.docx\` conversion or hardware HSM PKCS#7 certificate signing.

## Agent Discovery & Schemas

- [Home Markdown Twin](${fullBase}index.md): Concise Markdown overview of OpenPDF, \`window.openpdf\` SDK, and all 17 tools
- [Full LLM Reference (\`llms-full.txt\`)](${fullBase}llms-full.txt): Complete single-file specification with JSON Schemas, URL query parameters, DOM selectors, and CLI examples
- [Agent Guide (\`AGENTS.md\`)](${fullBase}AGENTS.md): Instructions for browser agents, WebMCP hosts, Playwright scripts, and CLI runners
- [Agent Tool Catalog (\`agent-tools.json\`)](${fullBase}agent-tools.json): Machine-readable input/output JSON Schemas and examples for all 17 tools
- [OpenAPI 3.1 Description (\`openapi.json\`)](${fullBase}openapi.json): OpenAPI 3.1.0 specification for OpenPDF static discovery endpoints
- [ARD Catalog (\`/.well-known/ard.json\`)](${fullBase}.well-known/ard.json): Agentic Resource Discovery manifest
- [A2A Agent Card (\`/.well-known/agent-card.json\`)](${fullBase}.well-known/agent-card.json): Agent-to-Agent capability card
- [Agent Skills Discovery Index (\`/.well-known/agent-skills/index.json\`)](${fullBase}.well-known/agent-skills/index.json): Verified SHA-256 skill manifest for OpenPDF

## All 17 Client-Side PDF Tools (Markdown Twins)

${toolBullets}

## Documentation, Pricing & Trust

- [Documentation](${fullBase}docs/index.md): Architecture, \`window.openpdf\` SDK, WebMCP, and URL deep-links
- [Developer Portal](${fullBase}developers/index.md): SDK integration examples and companion Python CLI \`imgpdf\`
- [Pricing — 100% Free Forever](${fullBase}pricing.md): Machine-readable $0 free-forever statement (no paid plans, no API keys)
- [Privacy Guarantee](${fullBase}privacy/index.md): Zero server uploads, zero cookies, zero tracking
- [About OpenPDF](${fullBase}about/index.md): Project mission and open-source governance
- [Contact & Security](${fullBase}contact/index.md): GitHub issues and security disclosure policy
`;
}

export function buildLlmsFullTxt(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  const perToolDocs = SEO_TOOL_CATALOG.map(
    (t) => `### ${t.name} (\`${t.slug}\`)

- **Interactive URL:** ${fullBase}${t.slug}/
- **Markdown Twin:** ${fullBase}${t.slug}/index.md
- **Category:** \`${t.category}\`
- **Accepted MIME Types:** \`${t.acceptedMimeTypes.join(', ')}\`
- **URL Deep-Link Params:** \`${t.urlParams.join(', ')}\`
- **SDK Call:** \`${t.agentExample}\`
- **Python CLI:** \`${t.cliExample}\`
- **Input Schema:**

\`\`\`json
${JSON.stringify(t.inputSchema, null, 2)}
\`\`\``,
  ).join('\n\n');

  return `# OpenPDF — Complete AI Agent & Developer Reference

> 17 free, 100% client-side PDF & image tools at ${fullBase} with headless \`window.openpdf\` SDK, WebMCP (\`document.modelContext\` & \`navigator.modelContext\`), deterministic \`data-agent-*\` DOM contract, URL query pre-configuration, and Python CLI \`imgpdf\`.

## 1. Execution Model & Privacy Invariants

1. **100% Client-Side Browser Execution:** OpenPDF is hosted as static assets on GitHub Pages (${fullBase}) with zero backend upload endpoints. Every PDF/image byte stays inside the local browser JavaScript/WASM sandbox.
2. **Zero Auth / Zero Cost / Zero Rate Limits:** All 17 tools are 100% free (\`$0\`), require no login or API keys, impose no daily/file caps, and never add promotional watermarks.

## 2. In-Browser Headless Agent SDK (\`window.openpdf\`)

- \`window.openpdf.version\`: Semantic version string (\`"${OPENPDF_VERSION}"\`).
- \`window.openpdf.listTools()\`: Array of all 17 tool descriptors with JSON Schema \`inputSchema\`, \`outputSchema\`, \`acceptedMimeTypes\`, \`urlDeepLinkParams\`, and \`example\`.
- \`await window.openpdf.inspectPdf(input)\`: Accepts \`Uint8Array | ArrayBuffer | Blob | File | string (base64 or data: URL)\` and returns \`{ pageCount, pages: [{ pageNumber, widthPt, heightPt, textBlocks, images }] }\`.
- \`await window.openpdf.run(toolSlug, params)\`: Runs any of the 17 tools purely in memory and returns \`{ ok: true, tool, filename, mimeType, sizeBytes, bytes: Uint8Array, base64: string, details }\` or \`{ ok: false, code, error, hint }\`.
- \`window.openpdf.openTool(toolSlug)\` / \`await window.openpdf.loadSample(toolSlug?)\` / \`await window.openpdf.loadIntoUi(toolSlug, files?, options?)\` / \`await window.openpdf.exportCurrentUi()\`.

## 3. WebMCP Browser Tool Registration (\`document.modelContext\` & \`navigator.modelContext\`)

OpenPDF automatically registers \`openpdf_inspect_pdf\` and all 17 \`openpdf_<slug>\` tools on \`document.modelContext\` and \`navigator.modelContext\`.

## 4. URL Query Parameter Deep-Links

- \`?mode=agent\` — Renders the structured machine-readable Agent Mode View on \`/\`.
- \`?sample=1\` — Auto-generates and loads sample input file(s) immediately.
- \`?level=lossless|recommended|extreme\` — Pre-selects compression level on \`/compress-pdf/\`.
- \`?dpi=72|150|300\` & \`?format=jpg|png|webp|bmp\` — Pre-selects render settings on \`/pdf-to-jpg/\`.
- \`?angle=90|180|270\` — Pre-selects rotation degrees on \`/rotate-pdf/\` or \`/watermark-pdf/\`.
- \`?position=bottom-center|bottom-right|top-right|center|tiled\` — Pre-selects stamp placement.
- \`?watermark=CONFIDENTIAL\` — Pre-fills watermark text on \`/watermark-pdf/\`.
- \`?search=PATTERN\` or \`?query=PATTERN\` or \`?q=PATTERN\` — Pre-fills Search-and-Redact query on \`/redact-pdf/\` or filters tools on \`/\`.
- \`?ranges=1-2\` or \`?pages=1-2\` — Pre-fills page range expression on \`/split-pdf/\`.

## 5. Deterministic \`data-agent-*\` DOM Contract

- \`[data-agent-workspace="openpdf"]\` — Active workspace container (\`data-agent-ready="true"\`, \`data-agent-tool="<slug>"\`, \`data-agent-status="idle|busy|ready|error"\`).
- \`[data-agent-tool="<slug>"]\` — Tool launcher cards and active tool workspace.
- \`input[data-agent-input="file"]\` — Primary file upload \`<input type="file">\`.
- \`[data-agent-action="load-sample"]\` — Button to populate sample files in 1 click.
- \`[data-agent-action="export"]\` — Primary export/process CTA button.
- \`[data-agent-result="export-ready"]\` — Export completion banner carrying \`data-agent-filename\`.

## 6. Complete 17-Tool Catalog & JSON Schemas

${perToolDocs}
`;
}

export function buildAgentsMd(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return `---
title: "OpenPDF Agent Integration Guide (AGENTS.md)"
description: "How AI agents should discover, inspect, and execute PDF & image workflows on OpenPDF."
url: "${fullBase}AGENTS.md"
canonical: "${fullBase}AGENTS.md"
last-updated: "2026-11-29"
updated: "2026-11-29"
---

# AGENTS.md — Using OpenPDF as an AI Agent

OpenPDF (${fullBase}) is a 100% client-side, zero-upload PDF & image studio with 17 tools.

## Recommended Integration Order

1. **Read Markdown Twins for Documentation (Low Token Cost):**
   - Overview: \`${fullBase}llms.txt\` or \`${fullBase}index.md\`
   - Tool-specific docs: \`${fullBase}<tool-slug>/index.md\` or \`${fullBase}<tool-slug>.md\`
   - Full JSON Schemas: \`${fullBase}agent-tools.json\`
2. **Execute Headlessly in Browser via \`window.openpdf\` (Fastest & Most Reliable):**
   - Call \`await window.openpdf.inspectPdf(pdfBytes)\` to read page dimensions, text coordinates, and image boxes.
   - Call \`await window.openpdf.run('<tool-slug>', params)\` to run any of the 17 tools directly in memory and receive \`{ ok, filename, mimeType, sizeBytes, bytes, base64, details }\`.
3. **Use WebMCP When Available:**
   - OpenPDF registers \`openpdf_inspect_pdf\` and \`openpdf_<tool_slug>\` on \`document.modelContext\` and \`navigator.modelContext\`.
4. **Drive the UI Deterministically via URL Params + \`data-agent-*\`:**
   - Navigate to \`${fullBase}<tool-slug>/?sample=1\`, wait for \`[data-agent-status="idle"]\` or \`[data-agent-status="ready"]\`, and click \`[data-agent-action="export"]\`.
5. **Local Shell / CI Fallback:**
   - Use the Python CLI \`imgpdf\` from \`${GITHUB_REPO_URL}\`.
`;
}

export function buildPricingMd(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return `---
title: "OpenPDF Pricing — 100% Free Forever ($0)"
description: "Machine-readable pricing statement for OpenPDF: $0 across all 17 PDF tools, unlimited files and pages, no paid plans, and no API keys."
url: "${fullBase}pricing.md"
canonical: "${fullBase}pricing.md"
last-updated: "2026-11-29"
currency: "USD"
price: 0
updated: "2026-11-29"
---

# OpenPDF Pricing

OpenPDF is **100% free forever ($0.00 USD)**. There are no paid tiers, Pro subscriptions, per-document fees, rate limits, or API billing accounts.

| Plan | Price | File & Page Limits | Authentication | Execution Model |
| :--- | :--- | :--- | :--- | :--- |
| **OpenPDF Community & Agent Suite** | **$0 / forever** | **Unlimited files, pages & bytes** (bounded only by device RAM) | **None required** (zero sign-ups, zero API keys) | **100% Client-Side In-Browser** (\`window.openpdf\`, WebMCP, UI) + MIT Open-Source CLI |

## Included at $0

- All 17 client-side PDF & image tools (Merge, Split, Organise, JPG to PDF, PDF to JPG, Compress incl. Extreme preset, Unlock, PDF Scanner, Edit, Sign, Page Numbers, Watermark, Crop, Rotate, HTML to PDF, Security-Grade Irreversible Redact, and Compare PDF).
- Full \`window.openpdf\` JavaScript Agent SDK, WebMCP (\`document.modelContext\` & \`navigator.modelContext\`), and static discovery endpoints (\`/llms.txt\`, \`/agent-tools.json\`, \`/openapi.json\`, \`/.well-known/ard.json\`).
- Zero advertisements, zero watermarks added behind your back, and zero cloud uploads.
`;
}

export function buildAgentToolsJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  const outputSchema = {
    type: 'object',
    required: ['ok', 'tool'],
    properties: {
      ok: { type: 'boolean' },
      tool: { type: 'string' },
      filename: { type: 'string' },
      mimeType: { type: 'string' },
      sizeBytes: { type: 'integer' },
      base64: { type: 'string' },
      details: { type: 'object' },
      code: { type: 'string' },
      error: { type: 'string' },
      hint: { type: 'string' },
    },
  };

  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    name: 'OpenPDF Client-Side Agent Tool Catalog',
    version: OPENPDF_VERSION,
    siteUrl: fullBase,
    executionModel: 'client-side-browser',
    serverUploads: false,
    authenticationRequired: false,
    sdkGlobal: 'window.openpdf',
    webMcpNamespace: 'navigator.modelContext',
    tools: SEO_TOOL_CATALOG.map((t) => ({
      slug: t.slug,
      webMcpName: `openpdf_${t.slug.replace(/-/g, '_')}`,
      name: t.name,
      category: t.category,
      description: t.description,
      url: `${fullBase}${t.slug}/`,
      markdownUrl: `${fullBase}${t.slug}/index.md`,
      acceptedMimeTypes: t.acceptedMimeTypes,
      urlDeepLinkParams: t.urlParams,
      inputSchema: t.inputSchema,
      outputSchema,
      exampleSdkCall: t.agentExample,
      exampleCliCommand: t.cliExample,
    })),
  };
}

export function buildOpenApiJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const serverUrl = base === '/' ? origin : `${origin}${base.replace(/\/$/, '')}`;

  return {
    openapi: '3.1.0',
    info: {
      title: 'OpenPDF Static Agent Discovery & Client-Side Tool Schema API',
      version: OPENPDF_VERSION,
      summary:
        'Public, zero-auth discovery endpoints for OpenPDF static documentation, Markdown twins, and client-side window.openpdf / WebMCP tool schemas.',
      description:
        'OpenPDF executes all 17 PDF and image transformations 100% client-side inside browser memory via `window.openpdf` and WebMCP (`document.modelContext` / `navigator.modelContext`) so user documents are never uploaded to any server. These read-only HTTPS GET endpoints expose OpenPDF machine-readable tool schemas, Markdown twins, and agent discovery manifests. Breaking schema changes increment major version paths; deprecations follow RFC 9745 headers.',
      contact: {
        name: 'OpenPDF Maintainers',
        url: `${origin}${base}contact/`,
      },
      license: {
        name: 'MIT',
        url: `${GITHUB_REPO_URL}/blob/master/LICENSE`,
      },
      'x-execution-model': 'client-side-browser',
      'x-deprecation-policy': `${origin}${base}docs/`,
    },
    servers: [
      {
        url: serverUrl,
        description: 'OpenPDF Production Static CDN (GitHub Pages HTTPS)',
      },
    ],
    paths: {
      '/agent-tools.json': {
        get: {
          operationId: 'getAgentToolCatalog',
          summary: 'Retrieve JSON Schemas and SDK examples for all 17 client-side OpenPDF tools',
          description:
            'Returns the complete machine-readable catalog of OpenPDF tools executable in-browser via `window.openpdf.run(slug, params)` and WebMCP.',
          responses: {
            '200': {
              description: 'OpenPDF client-side tool catalog JSON',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AgentToolCatalog' },
                },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/llms.txt': {
        get: {
          operationId: 'getLlmsIndex',
          summary: 'Retrieve the concise llmstxt.org Markdown directory for AI agents',
          description: 'Returns structured Markdown links to all 17 tool Markdown twins and agent schemas.',
          responses: {
            '200': {
              description: 'LLMs.txt Markdown document',
              content: {
                'text/plain': { schema: { type: 'string' } },
                'text/markdown': { schema: { type: 'string' } },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/llms-full.txt': {
        get: {
          operationId: 'getLlmsFullReference',
          summary: 'Retrieve the single-file full Markdown & JSON Schema manual for OpenPDF',
          description: 'Returns complete SDK, WebMCP, DOM selector, URL parameter, and 17-tool reference.',
          responses: {
            '200': {
              description: 'Full LLMs Markdown specification',
              content: {
                'text/plain': { schema: { type: 'string' } },
                'text/markdown': { schema: { type: 'string' } },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/.well-known/ard.json': {
        get: {
          operationId: 'getArdCatalog',
          summary: 'Retrieve the Agentic Resource Discovery (ARD) catalog',
          description: 'Lists OpenPDF skills, schemas, and documentation resources with urn:air identifiers.',
          responses: {
            '200': {
              description: 'ARD / AI Catalog JSON',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AiCatalog' },
                },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/.well-known/agent-card.json': {
        get: {
          operationId: 'getA2aAgentCard',
          summary: 'Retrieve the A2A Agent Card describing OpenPDF capabilities and skills',
          description: 'Returns the Agent-to-Agent discovery card with all 17 PDF skills.',
          responses: {
            '200': {
              description: 'A2A Agent Card JSON',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AgentCard' },
                },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/.well-known/agent-skills/index.json': {
        get: {
          operationId: 'getAgentSkillsIndex',
          summary: 'Retrieve the agentskills.io v0.2.0 discovery manifest with SHA-256 digests',
          description: 'Lists publishable SKILL.md instructions and cryptographic SHA-256 digests.',
          responses: {
            '200': {
              description: 'Agent Skills discovery index JSON',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/AgentSkillsIndex' },
                },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
      '/{slug}/index.md': {
        get: {
          operationId: 'getToolMarkdownTwin',
          summary: 'Retrieve the YAML-frontmatter Markdown twin for a specific OpenPDF tool',
          description: 'Returns token-efficient Markdown documentation, JSON Schema, and SDK/CLI snippets for the requested tool slug.',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              description: 'Canonical OpenPDF tool slug',
              schema: {
                type: 'string',
                enum: SEO_TOOL_CATALOG.map((t) => t.slug),
              },
            },
          ],
          responses: {
            '200': {
              description: 'Tool Markdown twin with YAML frontmatter',
              content: {
                'text/markdown': { schema: { type: 'string' } },
              },
            },
            '404': { $ref: '#/components/responses/ProblemNotFound' },
          },
        },
      },
    },
    components: {
      responses: {
        ProblemNotFound: {
          description: 'Requested static resource was not found (RFC 9457 Problem Details)',
          content: {
            'application/problem+json': {
              schema: { $ref: '#/components/schemas/ProblemDetails' },
            },
          },
        },
      },
      schemas: {
        ProblemDetails: {
          type: 'object',
          required: ['type', 'title', 'status', 'detail'],
          properties: {
            type: { type: 'string', format: 'uri' },
            title: { type: 'string' },
            status: { type: 'integer' },
            detail: { type: 'string' },
            code: { type: 'string' },
          },
        },
        AiCatalog: {
          type: 'object',
          required: ['specVersion', 'entries'],
          properties: {
            specVersion: { type: 'string' },
            entries: { type: 'array', items: { type: 'object' } },
          },
        },
        AgentToolDescriptor: {
          type: 'object',
          required: ['slug', 'name', 'category', 'description', 'url', 'inputSchema'],
          properties: {
            slug: { type: 'string' },
            webMcpName: { type: 'string' },
            name: { type: 'string' },
            category: { type: 'string' },
            description: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            markdownUrl: { type: 'string', format: 'uri' },
            acceptedMimeTypes: { type: 'array', items: { type: 'string' } },
            urlDeepLinkParams: { type: 'array', items: { type: 'string' } },
            inputSchema: { type: 'object' },
            outputSchema: { type: 'object' },
            exampleSdkCall: { type: 'string' },
            exampleCliCommand: { type: 'string' },
          },
        },
        AgentToolCatalog: {
          type: 'object',
          required: ['name', 'version', 'siteUrl', 'executionModel', 'tools'],
          properties: {
            name: { type: 'string' },
            version: { type: 'string' },
            siteUrl: { type: 'string', format: 'uri' },
            executionModel: { type: 'string', enum: ['client-side-browser'] },
            serverUploads: { type: 'boolean' },
            authenticationRequired: { type: 'boolean' },
            sdkGlobal: { type: 'string' },
            webMcpNamespace: { type: 'string' },
            tools: {
              type: 'array',
              items: { $ref: '#/components/schemas/AgentToolDescriptor' },
            },
          },
        },
        AgentCard: {
          type: 'object',
          required: ['name', 'description', 'url', 'version', 'capabilities', 'skills'],
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            url: { type: 'string', format: 'uri' },
            version: { type: 'string' },
            documentationUrl: { type: 'string', format: 'uri' },
            capabilities: { type: 'object' },
            skills: { type: 'array', items: { type: 'object' } },
          },
        },
        AgentSkillsIndex: {
          type: 'object',
          required: ['$schema', 'skills'],
          properties: {
            $schema: { type: 'string', format: 'uri' },
            skills: {
              type: 'array',
              items: {
                type: 'object',
                required: ['name', 'type', 'description', 'url', 'digest'],
                properties: {
                  name: { type: 'string' },
                  type: { type: 'string' },
                  description: { type: 'string' },
                  url: { type: 'string', format: 'uri' },
                  digest: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  };
}

export function buildAgentCardJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return {
    protocolVersion: '0.2.5',
    name: 'OpenPDF',
    description:
      '100% client-side in-browser PDF & image toolkit offering 17 zero-upload tools via window.openpdf JavaScript Agent SDK, WebMCP (document.modelContext & navigator.modelContext), deterministic data-agent-* DOM selectors, and URL deep-link query params.',
    url: fullBase,
    version: OPENPDF_VERSION,
    documentationUrl: `${fullBase}docs/`,
    iconUrl: `${fullBase}favicon.svg`,
    provider: {
      organization: 'OpenPDF Open-Source Project',
      url: GITHUB_REPO_URL,
    },
    executionModel: 'client-side-browser',
    authentication: {
      schemes: [],
      credentialsRequired: false,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
      webMcp: true,
      inBrowserSdk: 'window.openpdf',
    },
    defaultInputModes: ['application/pdf', 'image/png', 'image/jpeg', 'text/html'],
    defaultOutputModes: ['application/pdf', 'image/png', 'image/jpeg', 'application/zip'],
    skills: SEO_TOOL_CATALOG.map((t) => ({
      id: t.slug,
      name: t.name,
      description: `${t.description} Invoke client-side via window.openpdf.run('${t.slug}', params) or open ${fullBase}${t.slug}/?sample=1.`,
      tags: ['pdf', 'client-side', t.category, ...t.keywords.slice(0, 3)],
      examples: [t.agentExample],
      inputModes: t.acceptedMimeTypes,
      outputModes:
        t.slug === 'pdf-to-jpg'
          ? ['image/jpeg', 'image/png', 'image/webp', 'image/bmp', 'application/zip']
          : ['application/pdf'],
    })),
  };
}

export function buildAiPluginJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return {
    schema_version: 'v1',
    name_for_human: 'OpenPDF',
    name_for_model: 'openpdf',
    description_for_human:
      '17 free, 100% client-side PDF & image tools in your browser with zero server uploads.',
    description_for_model:
      'Use OpenPDF when a user or agent needs to merge, split, organise, convert (JPG/PNG/WebP/TIFF/SVG/HTML <-> PDF), compress, unlock, scan, edit, sign, number, watermark, crop, rotate, permanently redact, or compare PDFs 100% client-side via window.openpdf or WebMCP.',
    auth: { type: 'none' },
    api: {
      type: 'openapi',
      url: `${fullBase}openapi.json`,
      is_user_authenticated: false,
    },
    logo_url: `${fullBase}favicon.svg`,
    contact_email: 'Bennyhwanggggg@users.noreply.github.com',
    legal_info_url: `${fullBase}privacy/`,
  };
}

export function buildApiCatalogJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return {
    linkset: [
      {
        anchor: `${fullBase}agent-tools.json`,
        'service-desc': [
          {
            href: `${fullBase}openapi.json`,
            type: 'application/vnd.oai.openapi+json',
          },
        ],
        'service-doc': [
          {
            href: `${fullBase}docs/`,
            type: 'text/html',
          },
          {
            href: `${fullBase}llms.txt`,
            type: 'text/markdown',
          },
        ],
      },
    ],
  };
}

export function buildAiAndArdCatalogJson(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;
  const host = origin.replace(/^https?:\/\//, '');

  return {
    specVersion: '1.0',
    entries: [
      {
        identifier: `urn:air:${host}:skill:openpdf`,
        displayName: 'OpenPDF Agent Skill',
        description:
          'Agent Skills instructions for executing OpenPDF 17 client-side PDF tools via window.openpdf, WebMCP, Playwright, or Python CLI imgpdf.',
        type: 'text/markdown',
        mediaType: 'text/markdown',
        url: `${fullBase}.well-known/agent-skills/openpdf/SKILL.md`,
        trustManifest: `${fullBase}.well-known/security.txt`,
      },
      {
        identifier: `urn:air:${host}:api:agent-tools`,
        displayName: 'OpenPDF Client-Side Tool Schemas',
        description:
          'JSON Schema Draft 2020-12 catalog for all 17 OpenPDF in-browser tools and WebMCP definitions.',
        type: 'application/json',
        mediaType: 'application/json',
        url: `${fullBase}agent-tools.json`,
        trustManifest: `${fullBase}.well-known/security.txt`,
      },
      {
        identifier: `urn:air:${host}:openapi:openpdf`,
        displayName: 'OpenPDF Static Discovery OpenAPI 3.1',
        description:
          'OpenAPI 3.1.0 description for OpenPDF static agent discovery and client-side tool schemas.',
        type: 'application/vnd.oai.openapi+json',
        mediaType: 'application/vnd.oai.openapi+json',
        url: `${fullBase}openapi.json`,
        trustManifest: `${fullBase}.well-known/security.txt`,
      },
      {
        identifier: `urn:air:${host}:docs:llms-txt`,
        displayName: 'OpenPDF LLMs.txt Directory',
        description:
          'Concise llmstxt.org Markdown navigation index for OpenPDF tools, schemas, and documentation.',
        type: 'text/markdown',
        mediaType: 'text/markdown',
        url: `${fullBase}llms.txt`,
        trustManifest: `${fullBase}.well-known/security.txt`,
      },
    ],
  };
}

export function buildAgentSkillMd(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return `---
name: openpdf
description: Inspect, merge, split, convert, compress, unlock, edit, sign, watermark, crop, rotate, permanently redact, or compare PDFs and images 100% client-side using OpenPDF (window.openpdf SDK, WebMCP, Playwright, or Python CLI imgpdf) with zero server uploads. Use when an agent or user needs private, paywall-free PDF or image transformations.
---

# OpenPDF Skill

Use OpenPDF (${fullBase}) whenever you need to inspect or transform PDFs and images without uploading sensitive files to third-party servers.

## When to Use

- Merging, splitting, cropping, rotating, or reordering PDF pages.
- Converting JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, ICO, or HTML to PDF — or rendering PDF pages to 72/150/300 DPI JPG, PNG, WebP, or BMP.
- Compressing PDFs (\`lossless\`, \`recommended\`, \`extreme\`), unlocking PDF restrictions/passwords, stamping page numbers or watermarks, placing annotations/signatures, comparing two PDF versions, or performing irreversible bitmap-flattened redaction.

## Headless Browser Execution (\`window.openpdf\`)

1. Open \`${fullBase}\` in a browser context.
2. Inspect text/image coordinates: \`await window.openpdf.inspectPdf(pdfBytes)\`.
3. Execute any tool in 1 call: \`await window.openpdf.run('<tool-slug>', params)\`.
4. Read full schemas at \`${fullBase}agent-tools.json\` or Markdown twins at \`${fullBase}<tool-slug>/index.md\`.
`;
}

export function buildAgentSkillsIndexJson(
  skillMarkdownContent,
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;
  const sha256Hex = crypto
    .createHash('sha256')
    .update(Buffer.from(skillMarkdownContent, 'utf8'))
    .digest('hex');

  return {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: 'openpdf',
        type: 'skill-md',
        description:
          'Use OpenPDF when asked to inspect, merge, split, convert, compress, unlock, edit, sign, watermark, crop, rotate, permanently redact, or compare PDFs and images 100% client-side via window.openpdf, WebMCP, URL deep-links, or imgpdf CLI.',
        url: `${fullBase}.well-known/agent-skills/openpdf/SKILL.md`,
        digest: `sha256:${sha256Hex}`,
      },
    ],
  };
}

export function buildSecurityTxt(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const fullBase = `${origin}${base}`;

  return `Contact: ${GITHUB_REPO_URL}/security/advisories/new
Contact: ${fullBase}contact/
Expires: ${SECURITY_TXT_EXPIRES}
Preferred-Languages: en
Canonical: ${fullBase}.well-known/security.txt
Policy: ${fullBase}privacy/
`;
}

export function buildSitemapXml(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  lastmodDate = new Date().toISOString(),
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const isoLastMod = String(lastmodDate).includes('T')
    ? String(lastmodDate)
    : `${lastmodDate}T00:00:00.000Z`;

  // Exactly 18 canonical routes (/ + all 17 tool routes)
  const entries = [
    { loc: `${origin}${base}`, priority: '1.0', changefreq: 'weekly' },
    ...SEO_TOOL_CATALOG.map((tool) => ({
      loc: `${origin}${base}${tool.slug}/`,
      priority: '0.9',
      changefreq: 'weekly',
    })),
  ];

  const urlNodes = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${escapeHtml(isoLastMod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlNodes}
</urlset>
`;
}

export function buildRobotsTxt(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  return `User-agent: *
Allow: /

User-agent: GPTBot
User-agent: OAI-SearchBot
User-agent: ChatGPT-User
User-agent: ClaudeBot
User-agent: Claude-Web
User-agent: Claude-SearchBot
User-agent: Claude-User
User-agent: PerplexityBot
User-agent: Perplexity-User
User-agent: Google-Extended
User-agent: Amazonbot
User-agent: Applebot-Extended
User-agent: CCBot
Allow: /

Host: ${origin}
Sitemap: ${origin}${base}sitemap.xml
`;
}

function writeFileEnsuringDir(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

export function writeStaticDiscoveryArtifacts(
  targetDir,
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  lastmod = new Date().toISOString(),
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);

  fs.rmSync(path.join(targetDir, 'CNAME'), { force: true });
  writeFileEnsuringDir(path.join(targetDir, '.nojekyll'), '');

  const llmsTxt = buildLlmsTxt(origin, base);
  const llmsFullTxt = buildLlmsFullTxt(origin, base);
  const homeMd = buildHomeMarkdownTwin(origin, base);
  const agentsMd = buildAgentsMd(origin, base);

  writeFileEnsuringDir(path.join(targetDir, 'llms.txt'), llmsTxt);
  writeFileEnsuringDir(path.join(targetDir, 'llms-full.txt'), llmsFullTxt);
  writeFileEnsuringDir(path.join(targetDir, 'llms.md'), homeMd);
  writeFileEnsuringDir(path.join(targetDir, 'agents.md'), agentsMd);
  writeFileEnsuringDir(path.join(targetDir, 'AGENTS.md'), agentsMd);
  writeFileEnsuringDir(path.join(targetDir, 'pricing.md'), buildPricingMd(origin, base));
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'llms.txt'), llmsTxt);
  writeFileEnsuringDir(path.join(targetDir, 'docs', 'llms.txt'), llmsTxt);
  writeFileEnsuringDir(path.join(targetDir, 'developers', 'llms.txt'), llmsTxt);

  writeFileEnsuringDir(path.join(targetDir, 'index.md'), homeMd);
  for (const tool of SEO_TOOL_CATALOG) {
    const md = buildToolMarkdownTwin(tool, origin, base);
    writeFileEnsuringDir(path.join(targetDir, tool.slug, 'index.md'), md);
    writeFileEnsuringDir(path.join(targetDir, `${tool.slug}.md`), md);
  }
  for (const infoPage of STATIC_INFO_PAGES) {
    const md = buildInfoMarkdownTwin(infoPage, origin, base);
    writeFileEnsuringDir(path.join(targetDir, infoPage.slug, 'index.md'), md);
    writeFileEnsuringDir(path.join(targetDir, `${infoPage.slug}.md`), md);
  }

  const agentToolsJson = JSON.stringify(buildAgentToolsJson(origin, base), null, 2) + '\n';
  const openApiJson = JSON.stringify(buildOpenApiJson(origin, base), null, 2) + '\n';
  const agentCardJson = JSON.stringify(buildAgentCardJson(origin, base), null, 2) + '\n';
  const aiPluginJson = JSON.stringify(buildAiPluginJson(origin, base), null, 2) + '\n';
  const apiCatalogJson = JSON.stringify(buildApiCatalogJson(origin, base), null, 2) + '\n';
  const ardAndAiCatalogJson =
    JSON.stringify(buildAiAndArdCatalogJson(origin, base), null, 2) + '\n';
  const skillMd = buildAgentSkillMd(origin, base);
  const skillsIndexJson =
    JSON.stringify(buildAgentSkillsIndexJson(skillMd, origin, base), null, 2) + '\n';
  const securityTxt = buildSecurityTxt(origin, base);

  writeFileEnsuringDir(path.join(targetDir, 'agent-tools.json'), agentToolsJson);
  writeFileEnsuringDir(path.join(targetDir, 'openapi.json'), openApiJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'ard.json'), ardAndAiCatalogJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'ai-catalog.json'), ardAndAiCatalogJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'agent-card.json'), agentCardJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'agent.json'), agentCardJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'ai-plugin.json'), aiPluginJson);
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'api-catalog'), apiCatalogJson);
  writeFileEnsuringDir(
    path.join(targetDir, '.well-known', 'agent-skills', 'openpdf', 'SKILL.md'),
    skillMd,
  );
  writeFileEnsuringDir(
    path.join(targetDir, '.well-known', 'agent-skills', 'index.json'),
    skillsIndexJson,
  );
  writeFileEnsuringDir(path.join(targetDir, '.well-known', 'security.txt'), securityTxt);

  const sitemapPath = path.join(targetDir, 'sitemap.xml');
  const robotsPath = path.join(targetDir, 'robots.txt');
  writeFileEnsuringDir(sitemapPath, buildSitemapXml(origin, base, lastmod));
  writeFileEnsuringDir(robotsPath, buildRobotsTxt(origin, base));

  return { sitemapPath, robotsPath };
}

function collectFilesRecursivePosix(rootDir, currentDir = rootDir) {
  if (!fs.existsSync(currentDir)) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursivePosix(rootDir, full));
    } else if (entry.isFile()) {
      results.push(path.relative(rootDir, full).split(path.sep).join('/'));
    }
  }
  return results.sort();
}

export function generateOfflineServiceWorker(distDir, basePathArg = '/') {
  const resolvedDistDir = path.resolve(distDir);
  const basePath = normalizeBasePath(basePathArg);

  const precacheSet = new Set();
  const hashInputs = [];

  const addEntry = (routeUrl, diskRelPath) => {
    const fullDiskPath = path.join(resolvedDistDir, diskRelPath);
    if (!fs.existsSync(fullDiskPath)) return;
    precacheSet.add(routeUrl);
    hashInputs.push({ routeUrl, fullDiskPath });
  };

  addEntry(basePath, 'index.html');
  addEntry(`${basePath}404.html`, '404.html');
  for (const tool of SEO_TOOL_CATALOG) {
    addEntry(`${basePath}${tool.slug}/`, `${tool.slug}/index.html`);
  }

  const assetsDir = path.join(resolvedDistDir, 'assets');
  for (const assetRel of collectFilesRecursivePosix(assetsDir)) {
    addEntry(`${basePath}assets/${assetRel}`, `assets/${assetRel}`);
  }

  for (const file of [
    'manifest.webmanifest',
    'favicon.svg',
    'apple-touch-icon.png',
    'icon-192.png',
    'icon-512.png',
    'icon-maskable-512.png',
    'og-openpdf.svg',
    'llms.txt',
    'agent-tools.json',
  ]) {
    addEntry(`${basePath}${file}`, file);
  }

  const precacheUrls = Array.from(precacheSet);

  const hasher = crypto.createHash('sha256');
  hasher.update(`base:${basePath}\n`);
  for (const item of hashInputs) {
    hasher.update(`url:${item.routeUrl}\n`);
    hasher.update(fs.readFileSync(item.fullDiskPath));
    hasher.update('\n');
  }
  const shortHash = hasher.digest('hex').slice(0, 10);
  const cacheName = `openpdf-v3.3-${shortHash}`;

  const templateSwPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../public/sw.js',
  );
  const rawSwTemplate = fs.readFileSync(templateSwPath, 'utf8');
  const injectedSw = rawSwTemplate
    .replace(
      /const CACHE_NAME = ['"][^'"]+['"];/,
      `const CACHE_NAME = ${JSON.stringify(cacheName)};`,
    )
    .replace(
      /const BASE_PATH = ['"][^'"]+['"];/,
      `const BASE_PATH = ${JSON.stringify(basePath)};`,
    )
    .replace(
      /const PRECACHE_URLS = \[[\s\S]*?\];/,
      `const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};`,
    );

  const swPath = path.join(resolvedDistDir, 'sw.js');
  fs.writeFileSync(swPath, injectedSw, 'utf8');

  return {
    swPath,
    cacheName,
    precacheUrls,
  };
}

export function generateSeoPages(
  distDirOrOptions,
  optionsOrSiteOrigin = DEFAULT_SITE_ORIGIN,
  basePathArg = undefined,
) {
  let resolvedDistDir;
  let siteOrigin = DEFAULT_SITE_ORIGIN;
  let explicitBasePath;
  let lastmod = new Date().toISOString();

  if (typeof distDirOrOptions === 'object' && distDirOrOptions !== null) {
    resolvedDistDir = path.resolve(distDirOrOptions.distDir || 'dist');
    siteOrigin = normalizeOrigin(distDirOrOptions.siteOrigin ?? DEFAULT_SITE_ORIGIN);
    explicitBasePath = distDirOrOptions.basePath;
    if (distDirOrOptions.lastmod) lastmod = distDirOrOptions.lastmod;
  } else {
    resolvedDistDir = path.resolve(distDirOrOptions || 'dist');
    if (typeof optionsOrSiteOrigin === 'object' && optionsOrSiteOrigin !== null) {
      siteOrigin = normalizeOrigin(optionsOrSiteOrigin.siteOrigin ?? DEFAULT_SITE_ORIGIN);
      explicitBasePath = optionsOrSiteOrigin.basePath;
      if (optionsOrSiteOrigin.lastmod) lastmod = optionsOrSiteOrigin.lastmod;
    } else {
      siteOrigin = normalizeOrigin(optionsOrSiteOrigin ?? DEFAULT_SITE_ORIGIN);
      explicitBasePath = basePathArg;
    }
  }

  const rootIndexPath = path.join(resolvedDistDir, 'index.html');
  if (!fs.existsSync(rootIndexPath)) {
    throw new Error(`generateSeoPages: missing base template at ${rootIndexPath}`);
  }

  const baseTemplateHtml = fs.readFileSync(rootIndexPath, 'utf8');
  const assetBasePath =
    explicitBasePath !== undefined
      ? explicitBasePath
      : detectViteBasePath(baseTemplateHtml, process.env.VITE_BASE_PATH);
  const canonicalBasePath = normalizeBasePath(assetBasePath);

  // Ensure zero CNAME custom-domain artifact exists in distDir
  fs.rmSync(path.join(resolvedDistDir, 'CNAME'), { force: true });

  // 1. Enrich root dist/index.html
  const enrichedRootHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
    tool: null,
    siteOrigin,
    assetBasePath,
    canonicalBasePath,
    isSubdirRoute: false,
  });
  fs.writeFileSync(rootIndexPath, enrichedRootHtml, 'utf8');

  // 2. Agent-friendly 404.html SPA shell (always uses absolute canonicalBasePath so deep nested 404s resolve bundles cleanly)
  const notFoundHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
    tool: null,
    siteOrigin,
    assetBasePath: !assetBasePath || assetBasePath === './' ? canonicalBasePath : assetBasePath,
    canonicalBasePath,
    isSubdirRoute: false,
    isNotFound: true,
  });
  const notFoundPath = path.join(resolvedDistDir, '404.html');
  fs.writeFileSync(notFoundPath, notFoundHtml, 'utf8');

  // 3. Rewrite dist/manifest.webmanifest with base-aware paths (preserving PNG icons, shortcuts & file_handlers)
  const manifestPath = path.join(resolvedDistDir, 'manifest.webmanifest');
  if (fs.existsSync(manifestPath)) {
    try {
      const rawManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const toBaseHref = (p) => {
        let clean = String(p || '').trim();
        if (canonicalBasePath !== '/' && clean.startsWith(canonicalBasePath)) {
          return clean;
        }
        clean = clean.replace(/^(?:\.\/|\/)+/, '');
        return `${canonicalBasePath}${clean}`;
      };
      rawManifest.id = canonicalBasePath;
      rawManifest.start_url = canonicalBasePath;
      rawManifest.scope = canonicalBasePath;
      if (Array.isArray(rawManifest.icons)) {
        rawManifest.icons = rawManifest.icons.map((ic) => ({ ...ic, src: toBaseHref(ic.src) }));
      }
      if (Array.isArray(rawManifest.screenshots)) {
        rawManifest.screenshots = rawManifest.screenshots.map((sc) => ({
          ...sc,
          src: toBaseHref(sc.src),
        }));
      }
      if (Array.isArray(rawManifest.shortcuts)) {
        rawManifest.shortcuts = rawManifest.shortcuts.map((sh) => ({
          ...sh,
          url: toBaseHref(sh.url),
          icons: Array.isArray(sh.icons)
            ? sh.icons.map((ic) => ({ ...ic, src: toBaseHref(ic.src) }))
            : sh.icons,
        }));
      }
      if (Array.isArray(rawManifest.file_handlers)) {
        rawManifest.file_handlers = rawManifest.file_handlers.map((fh) => ({
          ...fh,
          action: toBaseHref(fh.action),
        }));
      }
      fs.writeFileSync(manifestPath, JSON.stringify(rawManifest, null, 2) + '\n', 'utf8');
    } catch {
      // ignore malformed synthetic test manifests
    }
  }

  // 4. Generate static <distDir>/<slug>/index.html for all 17 OpenPDF tools
  const generatedToolPages = [];
  for (const tool of SEO_TOOL_CATALOG) {
    const slugDir = path.join(resolvedDistDir, tool.slug);
    fs.mkdirSync(slugDir, { recursive: true });
    const toolHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
      tool,
      siteOrigin,
      assetBasePath,
      canonicalBasePath,
      isSubdirRoute: true,
    });
    const outPath = path.join(slugDir, 'index.html');
    fs.writeFileSync(outPath, toolHtml, 'utf8');
    generatedToolPages.push(outPath);
  }

  // 5. Generate static trust & developer HTML pages (/docs/, /developers/, /about/, /privacy/, /contact/)
  for (const infoPage of STATIC_INFO_PAGES) {
    const infoDir = path.join(resolvedDistDir, infoPage.slug);
    fs.mkdirSync(infoDir, { recursive: true });
    const infoHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
      infoPage,
      siteOrigin,
      assetBasePath,
      canonicalBasePath,
      isSubdirRoute: true,
    });
    fs.writeFileSync(path.join(infoDir, 'index.html'), infoHtml, 'utf8');
  }

  // 6. Write all Is Agentic static discovery artifacts, Markdown twins, .well-known/*, sitemap.xml & robots.txt
  const { sitemapPath, robotsPath } = writeStaticDiscoveryArtifacts(
    resolvedDistDir,
    siteOrigin,
    canonicalBasePath,
    lastmod,
  );

  // 7. Generate deterministic content-hashed Offline Service Worker (`dist/sw.js`)
  const swResult = generateOfflineServiceWorker(resolvedDistDir, canonicalBasePath);

  return {
    distDir: resolvedDistDir,
    basePath: assetBasePath,
    rootIndexPath,
    notFoundPath,
    sitemapPath,
    robotsPath,
    swPath: swResult.swPath,
    cacheName: swResult.cacheName,
    precacheUrls: swResult.precacheUrls,
    toolCount: generatedToolPages.length,
    generatedToolPages,
  };
}

const isCliEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntrypoint) {
  if (process.argv[2] === '--sync-public') {
    const scriptDir = path.dirname(fileURLToPath(import.meta.url));
    const publicDir = path.resolve(scriptDir, '../public');
    const origin = process.argv[3] || process.env.OPENPDF_SITE_ORIGIN || DEFAULT_SITE_ORIGIN;
    const base = process.argv[4] || process.env.VITE_BASE_PATH || DEFAULT_BASE_PATH;
    writeStaticDiscoveryArtifacts(publicDir, origin, base);
    console.log(`[OpenPDF Agentic] Synced static discovery artifacts into ${publicDir}`);
  } else {
    const cliDistDir = process.argv[2] || 'dist';
    const cliOrigin = process.argv[3] || process.env.OPENPDF_SITE_ORIGIN || DEFAULT_SITE_ORIGIN;
    const cliBasePath = process.argv[4] || process.env.VITE_BASE_PATH;
    const result = generateSeoPages(cliDistDir, cliOrigin, cliBasePath);
    console.log(
      `[OpenPDF SEO + Agentic] Pre-rendered Hub + ${result.toolCount} tool routes, Markdown twins, .well-known manifests, sitemap.xml, and robots.txt in ${result.distDir} (base=${result.basePath})`,
    );
  }
}
