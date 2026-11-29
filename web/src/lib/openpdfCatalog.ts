export type OpenPdfToolSlug =
  | 'merge-pdf'
  | 'split-pdf'
  | 'organise-pdf'
  | 'jpg-to-pdf'
  | 'pdf-to-jpg'
  | 'compress-pdf'
  | 'unlock-pdf'
  | 'pdf-scanner'
  | 'edit-pdf'
  | 'sign-pdf'
  | 'page-numbers'
  | 'watermark-pdf'
  | 'crop-pdf'
  | 'rotate-pdf'
  | 'html-to-pdf'
  | 'redact-pdf'
  | 'compare-pdf';

export type OpenPdfToolCategory =
  | 'organize'
  | 'convert'
  | 'edit-sign'
  | 'optimize-security';

export interface OpenPdfFaqItem {
  question: string;
  answer: string;
}

export interface OpenPdfToolMeta {
  id: OpenPdfToolSlug;
  slug: OpenPdfToolSlug;
  name: string;
  shortLabel: string;
  category: OpenPdfToolCategory;
  accent: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  accept: string;
  faqs: OpenPdfFaqItem[];
}

export const OPENPDF_SITE_ORIGIN = 'https://bennyhwanggggg.github.io';
export const OPENPDF_DEFAULT_BASE_PATH = '/JPG-To-PDF-Converter/';

export const OPENPDF_HOME_SEO = {
  title: 'OpenPDF — Free Online PDF Tools • No Limits, No Sign-Up, 100% Private',
  description:
    'OpenPDF gives you 17 free client-side PDF tools — Merge, Split, Organise, JPG to PDF, PDF to JPG, Compress, Unlock, Scanner, Edit, Sign, Page Numbers, Watermark, Crop, Rotate, HTML to PDF, Redact, and Compare — 100% in your browser with zero server uploads.',
  faqs: [
    {
      question: 'Are my PDFs or images ever uploaded to a server when using OpenPDF?',
      answer:
        'Never. Every OpenPDF tool runs 100% locally inside your browser sandbox using WebAssembly and TypeScript engines. Zero bytes leave your device.',
    },
    {
      question: 'Are there any daily task caps, file size paywalls, or forced sign-ups?',
      answer:
        'No. OpenPDF is 100% Free Forever with Unlimited Files & Pages, No Sign-Ups, No Ads, and No Watermarks Added Behind Your Back.',
    },
    {
      question: 'Does OpenPDF work on iPhone / iPad Safari as well as desktop browsers?',
      answer:
        'Yes. OpenPDF is engineered for Mobile Safari, Chrome, Edge, and Firefox with offline PWA support, camera scanning, and native share sheets.',
    },
  ] satisfies OpenPdfFaqItem[],
} as const;

const IMAGE_AND_PDF_ACCEPT =
  'application/pdf,.pdf,image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp,image/gif,.gif,image/bmp,.bmp,image/tiff,.tif,.tiff,image/svg+xml,.svg,image/avif,.avif,image/x-icon,.ico,image/heic,.heic,image/heif,.heif';

const ALL_IMAGES_ACCEPT =
  'image/jpeg,.jpg,.jpeg,image/png,.png,image/webp,.webp,image/gif,.gif,image/bmp,.bmp,image/tiff,.tif,.tiff,image/svg+xml,.svg,image/avif,.avif,image/x-icon,.ico,image/heic,.heic,image/heif,.heif';

const PDF_ONLY_ACCEPT = 'application/pdf,.pdf';

export const OPENPDF_TOOLS: readonly OpenPdfToolMeta[] = [
  {
    id: 'merge-pdf',
    slug: 'merge-pdf',
    name: 'Merge PDF',
    shortLabel: 'Merge',
    category: 'organize',
    accent: '#dc2626',
    description:
      'Combine multiple PDF documents and images into a single ordered PDF directly in your browser.',
    seoTitle: 'Merge PDF Online Free — Combine PDFs Privately in Browser | OpenPDF',
    seoDescription:
      'Combine unlimited PDF files and images into one clean PDF document in seconds. 100% client-side, zero uploads, no file limits, and no sign-up required.',
    keywords: ['merge pdf', 'combine pdf', 'join pdf files', 'free pdf merger', 'private pdf merge'],
    accept: IMAGE_AND_PDF_ACCEPT,
    faqs: [
      {
        question: 'How many PDF files can I merge at once in OpenPDF?',
        answer:
          'There is no artificial file or page cap. You can drop dozens of PDFs and images, drag to reorder them, and export one merged PDF locally.',
      },
      {
        question: 'Does merging PDFs reduce vector text quality?',
        answer:
          'No. OpenPDF copies original PDF vector streams losslessly so text, links, and sharp vector graphics stay crisp.',
      },
      {
        question: 'Is it safe to merge confidential contracts or ID documents here?',
        answer:
          'Yes. Merging happens entirely in your browser memory with zero network uploads to any external server.',
      },
    ],
  },
  {
    id: 'split-pdf',
    slug: 'split-pdf',
    name: 'Split PDF',
    shortLabel: 'Split',
    category: 'organize',
    accent: '#ea580c',
    description:
      'Extract custom page ranges, split every N pages, or burst a PDF into individual single-page PDFs.',
    seoTitle: 'Split PDF Online Free — Extract PDF Pages Privately | OpenPDF',
    seoDescription:
      'Split PDF files by page ranges (e.g. 1-3, 5, 8-10), fixed intervals, or single pages without uploading your document. Instant local ZIP or PDF download.',
    keywords: ['split pdf', 'extract pdf pages', 'separate pdf', 'burst pdf', 'free pdf splitter'],
    accept: PDF_ONLY_ACCEPT,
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
      {
        question: 'Are extracted pages re-compressed or degraded?',
        answer:
          'No. OpenPDF copies the exact underlying page objects losslessly without rasterizing your text.',
      },
    ],
  },
  {
    id: 'organise-pdf',
    slug: 'organise-pdf',
    name: 'Organise PDF',
    shortLabel: 'Organise',
    category: 'organize',
    accent: '#d97706',
    description:
      'Visually reorder, duplicate, rotate, delete, and mix pages across PDFs with drag-and-drop thumbnails.',
    seoTitle: 'Organise PDF Pages Free — Reorder, Delete & Duplicate Pages | OpenPDF',
    seoDescription:
      'Rearrange PDF pages visually with drag-and-drop thumbnails. Delete unwanted pages, duplicate sections, and rotate individual pages 100% locally in your browser.',
    keywords: [
      'organise pdf',
      'organize pdf pages',
      'reorder pdf pages',
      'rearrange pdf',
      'delete pdf pages',
    ],
    accept: IMAGE_AND_PDF_ACCEPT,
    faqs: [
      {
        question: 'Can I reorder pages on a touchscreen phone or tablet?',
        answer:
          'Yes. Dedicated touch drag handles and quick move buttons make rearranging PDF pages smooth on Mobile Safari and Android.',
      },
      {
        question: 'Can I undo an accidental page deletion or reorder?',
        answer:
          'Yes. Use Undo/Redo (Ctrl/Cmd+Z or the toolbar controls) to revert page deletions, rotations, and reorders.',
      },
      {
        question: 'Can I insert image pages in the middle of an existing PDF?',
        answer:
          'Yes. Drop JPG, PNG, WebP, TIFF, or SVG files alongside your PDF and drag them to any page position before exporting.',
      },
    ],
  },
  {
    id: 'jpg-to-pdf',
    slug: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortLabel: 'JPG to PDF',
    category: 'convert',
    accent: '#2563eb',
    description:
      'Convert JPG, PNG, WebP, GIF, BMP, TIFF, SVG, AVIF, and ICO images into clean, print-ready PDF documents.',
    seoTitle: 'JPG to PDF Converter Free — Convert Images to PDF Offline | OpenPDF',
    seoDescription:
      'Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, and ICO images to PDF in your browser. Custom A4/Letter/Fit page sizes, margins, EXIF auto-rotation, zero uploads.',
    keywords: [
      'jpg to pdf',
      'jpeg to pdf',
      'png to pdf',
      'image to pdf converter',
      'webp to pdf',
      'tiff to pdf',
    ],
    accept: ALL_IMAGES_ACCEPT,
    faqs: [
      {
        question: 'Which image formats can I convert to PDF besides JPG?',
        answer:
          'OpenPDF supports JPG/JPEG, PNG, WebP, GIF, BMP, multi-page TIFF, SVG, AVIF, and ICO — plus HEIC/HEIF on browsers with native HEIC codecs such as Safari.',
      },
      {
        question: 'Will camera photos appear sideways in the exported PDF?',
        answer:
          'No. OpenPDF reads JPEG EXIF orientation metadata and normalizes portrait and landscape photos automatically without touching your original files.',
      },
      {
        question: 'Can I control page size, margins, and aspect-ratio fit?',
        answer:
          'Yes. Choose A4, US Letter, Legal, or exact image Fit, adjust margins, and pick white or custom background colors for transparent PNGs.',
      },
    ],
  },
  {
    id: 'pdf-to-jpg',
    slug: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortLabel: 'PDF to JPG',
    category: 'convert',
    accent: '#0284c7',
    description:
      'Render PDF pages into high-resolution JPG, PNG, WebP, or BMP images at 72, 150, or 300+ DPI.',
    seoTitle: 'PDF to JPG Converter Free — Export PDF Pages to JPG, PNG & WebP | OpenPDF',
    seoDescription:
      'Convert PDF pages into crisp 300 DPI JPG, PNG, WebP, or BMP images locally in your browser. Export single images or download all pages as a ZIP archive.',
    keywords: [
      'pdf to jpg',
      'pdf to png',
      'pdf to image',
      'pdf to webp',
      'high dpi pdf to jpg',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'What resolution (DPI) should I choose when converting PDF to JPG?',
        answer:
          'Use 150 DPI for crisp screen sharing and presentations, 300 DPI for print-quality images, or 72 DPI for lightweight web previews.',
      },
      {
        question: 'Can I export to lossless PNG or WebP instead of JPG?',
        answer:
          'Yes. Switch the output format between JPG, PNG, WebP, and BMP before exporting individual files or a bundled .zip archive.',
      },
      {
        question: 'How does OpenPDF handle oversized architectural or poster PDFs?',
        answer:
          'OpenPDF automatically clamps canvas dimensions within safe browser memory budgets (16.7M pixels) so even large CAD sheets render reliably on mobile.',
      },
    ],
  },
  {
    id: 'compress-pdf',
    slug: 'compress-pdf',
    name: 'Compress PDF',
    shortLabel: 'Compress',
    category: 'optimize-security',
    accent: '#16a34a',
    description:
      'Shrink PDF file size with Extreme, Recommended, or Lossless object-stream compression right on your device.',
    seoTitle: 'Compress PDF Online Free — Reduce PDF File Size Privately | OpenPDF',
    seoDescription:
      'Reduce PDF file size for email and portal uploads with Lossless, Recommended, or Extreme compression. 100% local in-browser PDF compressor with zero uploads.',
    keywords: [
      'compress pdf',
      'reduce pdf size',
      'shrink pdf',
      'optimize pdf',
      'free pdf compressor',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'What is the difference between Lossless, Recommended, and Extreme compression?',
        answer:
          'Lossless compacts PDF cross-reference tables into object streams and strips metadata without changing pixels; Recommended (~130 DPI) balances sharp text with big size savings; Extreme (~85 DPI) maximizes compression for strict upload portals.',
      },
      {
        question: 'Could Recommended compression ever make a tiny text-only PDF larger?',
        answer:
          'No. OpenPDF compares the re-encoded size against lossless optimization and automatically keeps the smaller output unless forced rasterization is requested.',
      },
      {
        question: 'Are my documents uploaded to a cloud server during compression?',
        answer:
          'Never. All page rendering, JPEG encoding, and object-stream packing execute locally inside your browser.',
      },
    ],
  },
  {
    id: 'unlock-pdf',
    slug: 'unlock-pdf',
    name: 'Unlock PDF',
    shortLabel: 'Unlock',
    category: 'optimize-security',
    accent: '#0d9488',
    description:
      'Remove PDF owner printing/copying restrictions or unlock password-protected PDFs you have the password for.',
    seoTitle: 'Unlock PDF Online Free — Remove PDF Password & Restrictions Privately | OpenPDF',
    seoDescription:
      'Unlock password-protected PDFs (using your password) or strip owner print/copy restrictions into a clean unencrypted PDF — 100% locally in your browser.',
    keywords: [
      'unlock pdf',
      'remove pdf password',
      'decrypt pdf',
      'remove pdf restrictions',
      'unlock pdf locally',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Can OpenPDF remove owner restrictions (print/copy lock) without a password?',
        answer:
          'Yes. PDFs that open without a user password prompt but restrict printing or copying are unlocked automatically with an empty password.',
      },
      {
        question: 'What if the PDF requires a user open password?',
        answer:
          'Enter the open password once so OpenPDF can decrypt the document locally in your browser and save a permanently unlocked copy.',
      },
      {
        question: 'Is my PDF password ever transmitted over the network?',
        answer:
          'Never. Decryption runs strictly in local browser memory via PDF.js and pdf-lib with zero network requests.',
      },
    ],
  },
  {
    id: 'pdf-scanner',
    slug: 'pdf-scanner',
    name: 'PDF Scanner',
    shortLabel: 'Scanner',
    category: 'convert',
    accent: '#4f46e5',
    description:
      'Scan paper documents with your phone or laptop camera and apply Magic Color or adaptive B&W document enhancement.',
    seoTitle: 'Online PDF Scanner Free — Camera Document Scan to Clean PDF | OpenPDF',
    seoDescription:
      'Turn phone camera photos into crisp scanned PDFs using adaptive B&W shadow removal, Magic Color enhancement, or Grayscale — 100% private in your browser.',
    keywords: [
      'pdf scanner',
      'scan to pdf',
      'camera to pdf',
      'document scanner online',
      'clean shadow scan pdf',
    ],
    accept: ALL_IMAGES_ACCEPT,
    faqs: [
      {
        question: 'How does the B&W Document filter remove uneven phone camera shadows?',
        answer:
          'OpenPDF computes a fast integral-image local adaptive threshold across each neighborhood so dark desk shadows become pure white while text stays razor-sharp black.',
      },
      {
        question: 'When should I use Magic Color instead of B&W Document?',
        answer:
          'Use Magic Color for stamped forms, highlighted notes, IDs, or receipts with colored ink — it whitens paper backgrounds while preserving vibrant colors.',
      },
      {
        question: 'Does PDF Scanner work directly with my iPhone or Android rear camera?',
        answer:
          'Yes. Tap Capture from Camera to snap multi-page scans straight from your rear camera without installing any app.',
      },
    ],
  },
  {
    id: 'edit-pdf',
    slug: 'edit-pdf',
    name: 'Edit PDF',
    shortLabel: 'Edit',
    category: 'edit-sign',
    accent: '#7c3aed',
    description:
      'Add text boxes, highlights, rectangles, ellipses, arrows/lines, freehand ink drawings, and images onto any PDF page.',
    seoTitle: 'Edit PDF Online Free — Add Text, Highlights, Shapes & Images | OpenPDF',
    seoDescription:
      'Annotate and edit PDF pages directly in your browser. Add text callouts, whiteout boxes, highlights, shapes, freehand ink, and images with zero watermarks.',
    keywords: [
      'edit pdf',
      'annotate pdf',
      'add text to pdf',
      'highlight pdf online',
      'free pdf editor',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Will my annotations shift position if I zoom in or resize my browser window?',
        answer:
          'No. OpenPDF stores all annotations in normalized 0..1 page coordinates aligned to the page CropBox so exported placement matches your preview at every zoom level.',
      },
      {
        question: 'Can I cover existing text and type replacement text over it?',
        answer:
          'Yes. Add a text annotation with an opaque white background fill (or place a solid white rectangle) to mask labels cleanly. For sensitive secrets, use Redact PDF instead.',
      },
      {
        question: 'Does Edit PDF add any promotional watermark to my saved document?',
        answer:
          'Never. Your edited PDF exports completely clean with zero branding or hidden watermarks.',
      },
    ],
  },
  {
    id: 'sign-pdf',
    slug: 'sign-pdf',
    name: 'Sign PDF',
    shortLabel: 'Sign',
    category: 'edit-sign',
    accent: '#9333ea',
    description:
      'Draw, type, or upload your signature and initials, add signer name and date stamps, and place them on any PDF page.',
    seoTitle: 'Sign PDF Online Free — Draw or Upload Signature Privately | OpenPDF',
    seoDescription:
      'Sign PDF contracts and forms privately in your browser. Draw smooth touch/mouse signatures, upload signature PNGs, add date stamps, and apply to one or all pages.',
    keywords: [
      'sign pdf',
      'electronic signature pdf',
      'add signature to pdf',
      'sign pdf free',
      'private pdf signer',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Is my signature image stored anywhere after I sign a PDF?',
        answer:
          'Never on any server. Your signature is rendered locally in your browser tab and embedded straight into your downloaded PDF.',
      },
      {
        question: 'Can I stamp my initials across every page of a multi-page agreement?',
        answer:
          'Yes. Enable "Apply to all pages" on a signature or initials placement to stamp every page at the exact same position automatically.',
      },
      {
        question: 'Can I include my printed name and signing date beneath the signature?',
        answer:
          'Yes. Optional signer name and date captions are stamped cleanly underneath your signature graphic.',
      },
    ],
  },
  {
    id: 'page-numbers',
    slug: 'page-numbers',
    name: 'Add Page Numbers',
    shortLabel: 'Page #',
    category: 'edit-sign',
    accent: '#0891b2',
    description:
      'Stamp customizable header or footer page numbers (1, Page 1 of N, Roman numerals) with cover-page skipping.',
    seoTitle: 'Add Page Numbers to PDF Free — Custom Header & Footer Numbering | OpenPDF',
    seoDescription:
      'Insert clean vector page numbers into any PDF. Choose 6 header/footer positions, "Page X of N" or Roman formats, custom font size, margins, and skip cover pages.',
    keywords: [
      'add page numbers to pdf',
      'number pdf pages',
      'pdf footer page numbers',
      'bates style pdf numbering',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Can I skip numbering on my PDF cover page?',
        answer:
          'Yes. Set Start Page to 2 (and Start Number to 1 or 2) so your title cover stays clean while body pages are numbered sequentially.',
      },
      {
        question: 'Which numbering formats are supported?',
        answer:
          'Choose plain numbers (1), "Page 1", "1 / N", "Page 1 of N", or lowercase/uppercase Roman numerals (i, ii, iii / I, II, III).',
      },
      {
        question: 'Do page numbers align properly on previously cropped PDFs?',
        answer:
          'Yes. OpenPDF anchors stamps relative to each page’s visible CropBox so headers and footers never land outside cropped margins.',
      },
    ],
  },
  {
    id: 'watermark-pdf',
    slug: 'watermark-pdf',
    name: 'Add Watermark',
    shortLabel: 'Watermark',
    category: 'edit-sign',
    accent: '#db2777',
    description:
      'Stamp translucent diagonal, corner, centered, or tiled mosaic text and logo image watermarks across PDF pages.',
    seoTitle: 'Add Watermark to PDF Free — Text & Logo Mosaic Watermarker | OpenPDF',
    seoDescription:
      'Stamp custom CONFIDENTIAL/DRAFT text or PNG/JPG logo watermarks onto PDF pages. Adjust opacity, rotation, diagonal placement, or full-page tile mosaic privately.',
    keywords: [
      'watermark pdf',
      'add watermark to pdf',
      'stamp confidential pdf',
      'pdf logo watermark',
      'tile watermark pdf',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Can I stamp a repeating tiled watermark grid across the entire page?',
        answer:
          'Yes. Select the "Tile" placement mode to repeat your text or logo watermark in an angled mosaic across every selected page.',
      },
      {
        question: 'Can I use a transparent PNG company logo as a watermark?',
        answer:
          'Yes. Upload any PNG or JPG image, adjust opacity and scale, and stamp it in any corner, dead-center, diagonally, or tiled.',
      },
      {
        question: 'Can I watermark only specific pages of my PDF?',
        answer:
          'Yes. Pass target page indices to apply watermarks selectively while leaving other pages untouched.',
      },
    ],
  },
  {
    id: 'crop-pdf',
    slug: 'crop-pdf',
    name: 'Crop PDF',
    shortLabel: 'Crop',
    category: 'organize',
    accent: '#65a30d',
    description:
      'Trim PDF page margins losslessly in points, millimeters, or percentages across all, odd, even, or selected pages.',
    seoTitle: 'Crop PDF Online Free — Trim PDF Margins Losslessly | OpenPDF',
    seoDescription:
      'Crop whitespace margins from PDF pages losslessly in millimeters, points, or percentages. Target all pages, odd/even mirrored spreads, or single pages in browser.',
    keywords: ['crop pdf', 'trim pdf margins', 'cut pdf margins', 'resize pdf cropbox'],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Does cropping a PDF blur vector text or formulas?',
        answer:
          'No. OpenPDF updates the PDF CropBox and MediaBox geometry directly via pdf-lib without rasterizing vectors or text.',
      },
      {
        question: 'Can I crop different margins on odd and even book pages?',
        answer:
          'Yes. Target all pages, odd pages only, even pages only, or an explicit list of page numbers.',
      },
      {
        question: 'What prevents accidental zero-width or inverted crops?',
        answer:
          'OpenPDF validates crop bounds before saving and guarantees every cropped page retains at least 10×10 points of visible area.',
      },
    ],
  },
  {
    id: 'rotate-pdf',
    slug: 'rotate-pdf',
    name: 'Rotate PDF',
    shortLabel: 'Rotate',
    category: 'organize',
    accent: '#ca8a04',
    description:
      'Rotate all pages, even/odd pages, portrait/landscape pages, or individual pages by 90°, 180°, or 270° losslessly.',
    seoTitle: 'Rotate PDF Online Free — Permanently Save Rotated PDF Pages | OpenPDF',
    seoDescription:
      'Rotate upside-down or sideways PDF pages by 90°, 180°, or 270° losslessly and save permanently. Filter by all, portrait, landscape, odd, or even pages.',
    keywords: [
      'rotate pdf',
      'turn pdf sideways',
      'flip pdf upside down',
      'rotate landscape pdf pages',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Is the rotation saved permanently when I open the PDF in another viewer?',
        answer:
          'Yes. OpenPDF writes normalized orthogonal /Rotate page attributes into the exported PDF file so every viewer opens it upright.',
      },
      {
        question: 'Can I rotate only sideways landscape pages in a mixed scan packet?',
        answer:
          'Yes. Target "landscape" or "portrait" pages specifically so only mismatched pages are rotated while upright pages stay untouched.',
      },
      {
        question: 'Does rotating a PDF change image quality or file size?',
        answer:
          'No. Orthogonal 90°/180°/270° PDF rotation is 100% metadata-based and lossless.',
      },
    ],
  },
  {
    id: 'html-to-pdf',
    slug: 'html-to-pdf',
    name: 'HTML to PDF',
    shortLabel: 'HTML to PDF',
    category: 'convert',
    accent: '#059669',
    description:
      'Convert HTML markup with headings, styled paragraphs, lists, code blocks, and bordered tables into multi-page vector PDFs.',
    seoTitle: 'HTML to PDF Converter Free — Render HTML & Tables to Vector PDF | OpenPDF',
    seoDescription:
      'Paste or upload HTML with headings, lists, code blocks, inline styles, and tables to generate crisp, searchable multi-page PDFs 100% client-side.',
    keywords: [
      'html to pdf',
      'convert html to pdf',
      'html table to pdf',
      'webpage markup to pdf',
    ],
    accept: 'text/html,.html,.htm,text/plain,.txt',
    faqs: [
      {
        question: 'Are PDFs generated by HTML to PDF selectable and searchable text?',
        answer:
          'Yes. Unlike screenshot-based tools, OpenPDF lays out real PDF vector typography with automatic word wrapping and multi-page pagination.',
      },
      {
        question: 'Which HTML elements and styles are supported?',
        answer:
          'Headings (h1-h6), paragraphs, bold/italic/code spans, preformatted code blocks, blockquotes, ordered/unordered lists, links, horizontal rules, tables with header shading and wrapped cells, and color/alignment styles.',
      },
      {
        question: 'Does HTML to PDF work offline and in Mobile Safari without server rendering?',
        answer:
          'Yes. Layout runs 100% in TypeScript + pdf-lib with zero server round-trips and zero tainted-canvas browser bugs.',
      },
    ],
  },
  {
    id: 'redact-pdf',
    slug: 'redact-pdf',
    name: 'Redact PDF',
    shortLabel: 'Redact',
    category: 'optimize-security',
    accent: '#b91c1c',
    description:
      'Permanently and irreversibly destroy sensitive text and regions from PDF pages with metadata scrubbing.',
    seoTitle: 'Redact PDF Online Free — True Irreversible Client-Side Redaction | OpenPDF',
    seoDescription:
      'Search and permanently redact SSNs, names, and confidential data from PDFs in your browser. Destroys underlying text vectors on redacted pages and scrubs metadata.',
    keywords: [
      'redact pdf',
      'black out pdf text permanently',
      'remove sensitive info pdf',
      'sanitize pdf metadata',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Can someone copy-paste or extract hidden text from underneath OpenPDF redactions?',
        answer:
          'No. Unlike naive editors that merely draw a black rectangle over selectable text, OpenPDF flattens redacted pages into a sanitized bitmap with solid pixels burned over every redaction box before rebuilding a fresh metadata-scrubbed PDF.',
      },
      {
        question: 'Can I search for patterns like SSNs, emails, or names across all pages?',
        answer:
          'Yes. Use literal or regular-expression text search to locate matches across upright and rotated pages automatically before applying irreversible redaction.',
      },
      {
        question: 'Are unredacted pages kept crisp?',
        answer:
          'Yes. Unless "Sanitize all pages" is enabled, pages with zero redactions are copied cleanly while redacted pages are permanently raster-sanitized at high DPI.',
      },
    ],
  },
  {
    id: 'compare-pdf',
    slug: 'compare-pdf',
    name: 'Compare PDF',
    shortLabel: 'Compare',
    category: 'optimize-security',
    accent: '#4338ca',
    description:
      'Compare two PDF versions side-by-side with line-level text diffs, pixel-change overlays, and downloadable PDF diff reports.',
    seoTitle: 'Compare PDF Online Free — Text & Visual PDF Diff Tool | OpenPDF',
    seoDescription:
      'Compare two PDF revisions privately in your browser. Spot added/removed text lines, inspect pixel-level visual differences, and export a Comparison Report PDF.',
    keywords: [
      'compare pdf',
      'pdf diff',
      'find differences between two pdfs',
      'contract revision compare pdf',
    ],
    accept: PDF_ONLY_ACCEPT,
    faqs: [
      {
        question: 'Does Compare PDF detect both text edits and visual layout shifts?',
        answer:
          'Yes. OpenPDF computes LCS text diffs per page (additions, deletions, similarity %) and also provides pixel-by-pixel RGBA visual diff highlighting.',
      },
      {
        question: 'Can I export a summary report of all differences found?',
        answer:
          'Yes. Export a multi-page Comparison Report PDF summarizing overall similarity, changed page counts, and exact added/removed lines.',
      },
      {
        question: 'Is comparing sensitive legal redlines safe in OpenPDF?',
        answer:
          'Yes. Both PDF revisions stay 100% inside your local browser tab with zero server uploads.',
      },
    ],
  },
] as const;

export const OPENPDF_TOOL_SLUGS: readonly OpenPdfToolSlug[] = OPENPDF_TOOLS.map(
  (tool) => tool.slug,
);

export const OPENPDF_TOOLS_BY_SLUG: Record<OpenPdfToolSlug, OpenPdfToolMeta> =
  OPENPDF_TOOLS.reduce(
    (acc, tool) => {
      acc[tool.slug] = tool;
      return acc;
    },
    {} as Record<OpenPdfToolSlug, OpenPdfToolMeta>,
  );

const SLUG_ALIASES: Record<string, OpenPdfToolSlug> = {
  'organize-pdf': 'organise-pdf',
};

export function isValidToolSlug(value: string): value is OpenPdfToolSlug {
  return Object.prototype.hasOwnProperty.call(OPENPDF_TOOLS_BY_SLUG, value);
}

export function getToolMeta(slugOrAlias: string): OpenPdfToolMeta | undefined {
  const cleaned = slugOrAlias.trim().toLowerCase();
  if (isValidToolSlug(cleaned)) {
    return OPENPDF_TOOLS_BY_SLUG[cleaned];
  }
  const mapped = SLUG_ALIASES[cleaned];
  return mapped ? OPENPDF_TOOLS_BY_SLUG[mapped] : undefined;
}

export function normalizeBasePath(basePath: string = OPENPDF_DEFAULT_BASE_PATH): string {
  const trimmed = (basePath || '/').trim();
  if (!trimmed || trimmed === '.' || trimmed === './') {
    return '/';
  }
  let normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (!normalized.endsWith('/')) {
    normalized = `${normalized}/`;
  }
  return normalized.replace(/\/{2,}/g, '/');
}

export function buildToolPath(
  slug?: OpenPdfToolSlug | null,
  basePath: string = OPENPDF_DEFAULT_BASE_PATH,
): string {
  const base = normalizeBasePath(basePath);
  if (!slug) {
    return base;
  }
  const meta = getToolMeta(slug);
  if (!meta) {
    return base;
  }
  return `${base}${meta.slug}/`;
}

export function resolveToolSlugFromUrl(
  pathname: string,
  search: string = '',
  basePath: string = OPENPDF_DEFAULT_BASE_PATH,
): OpenPdfToolSlug | null {
  if (search) {
    const rawQuery = search.startsWith('?') ? search.slice(1) : search;
    const params = new URLSearchParams(rawQuery);
    const queryTool = params.get('tool');
    if (queryTool) {
      const fromQuery = getToolMeta(queryTool);
      if (fromQuery) {
        return fromQuery.slug;
      }
    }
  }

  const base = normalizeBasePath(basePath);
  let relativePath = (pathname || '/').trim();
  // Strip trailing index.html if present
  relativePath = relativePath.replace(/\/index\.html$/i, '/');

  if (base !== '/' && relativePath.toLowerCase().startsWith(base.toLowerCase())) {
    relativePath = relativePath.slice(base.length);
  } else if (
    base !== '/' &&
    `${relativePath.toLowerCase()}/` === base.toLowerCase()
  ) {
    relativePath = '';
  }

  const segments = relativePath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const segment of segments) {
    const matched = getToolMeta(segment);
    if (matched) {
      return matched.slug;
    }
  }

  return null;
}

export function buildSoftwareApplicationJsonLd(
  tool?: OpenPdfToolMeta | null,
  siteOrigin: string = OPENPDF_SITE_ORIGIN,
  basePath: string = OPENPDF_DEFAULT_BASE_PATH,
): Record<string, unknown> {
  const origin = siteOrigin.replace(/\/+$/, '');
  const path = buildToolPath(tool?.slug ?? null, basePath);
  const canonicalUrl = `${origin}${path}`;

  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: tool ? `${tool.name} — OpenPDF` : 'OpenPDF — Free Online PDF Tools',
    url: canonicalUrl,
    description: tool ? tool.seoDescription : OPENPDF_HOME_SEO.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (Web Browser — Desktop, iOS Safari, Android)',
    browserRequirements: 'Requires a modern HTML5 web browser with JavaScript enabled',
    isAccessibleForFree: true,
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    featureList: [
      '100% Free Forever',
      'Unlimited Files & Pages',
      'No Sign-Ups',
      'No Ads',
      'No Watermarks Added Behind Your Back',
      '100% Client-Side In-Browser Processing (Zero Server Uploads)',
    ],
  };
}

export function buildFaqJsonLd(
  faqs: readonly OpenPdfFaqItem[],
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };
}

/**
 * Printable WinAnsi (Windows-1252) extra code points in the 0x80..0x9F range supported by pdf-lib StandardFonts.
 */
const WIN_ANSI_EXTRA_CODEPOINTS = new Set<number>([
  0x20ac, // €
  0x201a, // ‚
  0x0192, // ƒ
  0x201e, // „
  0x2026, // …
  0x2020, // †
  0x2021, // ‡
  0x02c6, // ˆ
  0x2030, // ‰
  0x0160, // Š
  0x2039, // ‹
  0x0152, // Œ
  0x017d, // Ž
  0x2018, // ‘
  0x2019, // ’
  0x201c, // “
  0x201d, // ”
  0x2022, // •
  0x2013, // –
  0x2014, // —
  0x02dc, // ˜
  0x2122, // ™
  0x0161, // š
  0x203a, // ›
  0x0153, // œ
  0x017e, // ž
  0x0178, // Ÿ
]);

const UNICODE_TYPOGRAPHIC_REPLACEMENTS: Record<string, string> = {
  '→': '->',
  '➔': '->',
  '➜': '->',
  '⟶': '->',
  '⇒': '=>',
  '←': '<-',
  '⟵': '<-',
  '⇐': '<=',
  '↔': '<->',
  '⟷': '<->',
  '⇔': '<=>',
  '✓': '[OK]',
  '✔': '[OK]',
  '✅': '[OK]',
  '☑': '[OK]',
  '✗': '[X]',
  '✘': '[X]',
  '❌': '[X]',
  '☒': '[X]',
  '•': '*',
  '●': '*',
  '◦': '-',
  '▪': '*',
  '▸': '>',
  '‣': '>',
  '—': '-',
  '–': '-',
  '―': '-',
  '−': '-',
  '“': '"',
  '”': '"',
  '„': '"',
  '‘': "'",
  '’': "'",
  '‚': "'",
  '…': '...',
  '\u00a0': ' ',
  '\u202f': ' ',
  '\u2007': ' ',
  '\u2009': ' ',
  '\u200b': '',
  '\u200c': '',
  '\u200d': '',
  '\ufeff': '',
  '\ufe0f': '',
  '\ufe0e': '',
  '≤': '<=',
  '≥': '>=',
  '≠': '!=',
  '≈': '~=',
};

export interface WinAnsiFontLike {
  encodeText(text: string): unknown;
}

function isWinAnsiCodePoint(cp: number): boolean {
  if (cp >= 0x20 && cp <= 0x7e) return true;
  if (cp >= 0xa0 && cp <= 0xff) return true;
  return WIN_ANSI_EXTRA_CODEPOINTS.has(cp);
}

function canEncodeChar(ch: string, font?: WinAnsiFontLike): boolean {
  const cp = ch.codePointAt(0);
  if (cp === undefined) return false;
  if (!isWinAnsiCodePoint(cp)) return false;
  if (!font) return true;
  try {
    font.encodeText(ch);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sanitizes arbitrary Unicode text into a string guaranteed to encode cleanly
 * with pdf-lib `StandardFonts` (WinAnsi) without throwing `WinAnsi cannot encode ...`
 * during `font.widthOfTextAtSize()` or `page.drawText()`.
 */
export function toWinAnsiSafe(text: string, font?: WinAnsiFontLike): string {
  if (!text) return '';

  // Normalize line endings and tabs into safe printable spaces for single-line PDF font calls
  const normalizedWhitespace = text
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\t/g, '  ');

  let out = '';
  for (const ch of normalizedWhitespace) {
    if (Object.prototype.hasOwnProperty.call(UNICODE_TYPOGRAPHIC_REPLACEMENTS, ch)) {
      const mapped = UNICODE_TYPOGRAPHIC_REPLACEMENTS[ch];
      if (!mapped) continue;
      for (const mCh of mapped) {
        out += canEncodeChar(mCh, font) ? mCh : '?';
      }
      continue;
    }

    const cp = ch.codePointAt(0) ?? 0;
    // Strip ASCII/C1 control characters
    if (cp < 0x20 || (cp >= 0x7f && cp <= 0x9f)) {
      continue;
    }

    if (canEncodeChar(ch, font)) {
      out += ch;
      continue;
    }

    // Try NFKD decomposition to strip diacritics from extended Latin characters (e.g. ā -> a, ł -> l)
    const decomposed = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    if (decomposed && decomposed !== ch) {
      let decomposedOk = true;
      let buf = '';
      for (const dCh of decomposed) {
        if (canEncodeChar(dCh, font)) {
          buf += dCh;
        } else {
          decomposedOk = false;
          break;
        }
      }
      if (decomposedOk && buf.length > 0) {
        out += buf;
        continue;
      }
    }

    out += '?';
  }

  return out;
}
