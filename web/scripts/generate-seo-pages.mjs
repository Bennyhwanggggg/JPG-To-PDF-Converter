#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DEFAULT_SITE_ORIGIN = 'https://openpdf.bennyhwang.me';
export const LEGACY_GITHUB_SITE_ORIGIN = 'https://bennyhwanggggg.github.io';
export const DEFAULT_BASE_PATH = '/';

export function resolveDefaultSiteOrigin(basePath = '/') {
  return normalizeBasePath(basePath) === '/' ? DEFAULT_SITE_ORIGIN : LEGACY_GITHUB_SITE_ORIGIN;
}

export const HOME_PAGE_SEO = {
  title: 'OpenPDF — Free Online PDF Tools • No Limits, No Sign-Up, 100% Private',
  h1: 'OpenPDF — 17 Free Client-Side Online PDF Tools',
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
  ],
};

export const SEO_TOOL_CATALOG = [
  {
    slug: 'merge-pdf',
    name: 'Merge PDF',
    category: 'organize',
    description:
      'Combine multiple PDF documents and images into a single ordered PDF directly in your browser.',
    seoTitle: 'Merge PDF Online Free — Combine PDFs Privately in Browser | OpenPDF',
    seoDescription:
      'Combine unlimited PDF files and images into one clean PDF document in seconds. 100% client-side, zero uploads, no file limits, and no sign-up required.',
    keywords: ['merge pdf', 'combine pdf', 'join pdf files', 'free pdf merger', 'private pdf merge'],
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
    seoTitle: 'Split PDF Online Free — Extract PDF Pages Privately | OpenPDF',
    seoDescription:
      'Split PDF files by page ranges (e.g. 1-3, 5, 8-10), fixed intervals, or single pages without uploading your document. Instant local ZIP or PDF download.',
    keywords: ['split pdf', 'extract pdf pages', 'separate pdf', 'burst pdf', 'free pdf splitter'],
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
      'Visually reorder, duplicate, rotate, delete, and mix pages across PDFs with drag-and-drop thumbnails.',
    seoTitle: 'Organise PDF Pages Free — Reorder, Delete & Duplicate Pages | OpenPDF',
    seoDescription:
      'Rearrange PDF pages visually with drag-and-drop thumbnails. Delete unwanted pages, duplicate sections, and rotate individual pages 100% locally in your browser.',
    keywords: ['organise pdf', 'organize pdf pages', 'reorder pdf pages', 'rearrange pdf'],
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
    seoTitle: 'JPG to PDF Converter Free — Convert Images to PDF Offline | OpenPDF',
    seoDescription:
      'Convert JPG, PNG, WebP, TIFF, SVG, AVIF, BMP, GIF, and ICO images to PDF in your browser. Custom A4/Letter/Fit page sizes, margins, EXIF auto-rotation, zero uploads.',
    keywords: ['jpg to pdf', 'jpeg to pdf', 'png to pdf', 'image to pdf converter', 'webp to pdf'],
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
      'Render PDF pages into high-resolution JPG, PNG, WebP, or BMP images at 72, 150, or 300+ DPI.',
    seoTitle: 'PDF to JPG Converter Free — Export PDF Pages to JPG, PNG & WebP | OpenPDF',
    seoDescription:
      'Convert PDF pages into crisp 300 DPI JPG, PNG, WebP, or BMP images locally in your browser. Export single images or download all pages as a ZIP archive.',
    keywords: ['pdf to jpg', 'pdf to png', 'pdf to image', 'pdf to webp', 'high dpi pdf to jpg'],
    faqs: [
      {
        question: 'What resolution (DPI) should I choose when converting PDF to JPG?',
        answer:
          'Use 150 DPI for crisp screen sharing, 300 DPI for print-quality images, or 72 DPI for lightweight previews.',
      },
      {
        question: 'Can I export to lossless PNG or WebP instead of JPG?',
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
    seoTitle: 'Compress PDF Online Free — Reduce PDF File Size Privately | OpenPDF',
    seoDescription:
      'Reduce PDF file size for email and portal uploads with Lossless, Recommended, or Extreme compression. 100% local in-browser PDF compressor with zero uploads.',
    keywords: ['compress pdf', 'reduce pdf size', 'shrink pdf', 'optimize pdf'],
    faqs: [
      {
        question: 'What is the difference between Lossless, Recommended, and Extreme compression?',
        answer:
          'Lossless compacts PDF cross-reference tables into object streams without changing pixels; Recommended (~130 DPI) balances crisp text and high savings; Extreme (~85 DPI) maximizes size reduction.',
      },
      {
        question: 'Could Recommended compression make a tiny text-only PDF larger?',
        answer:
          'No. OpenPDF compares against lossless output and automatically returns the smaller file unless forced rasterization is chosen.',
      },
    ],
  },
  {
    slug: 'unlock-pdf',
    name: 'Unlock PDF',
    category: 'optimize-security',
    description:
      'Remove PDF owner printing/copying restrictions or unlock password-protected PDFs you have the password for.',
    seoTitle: 'Unlock PDF Online Free — Remove PDF Password & Restrictions Privately | OpenPDF',
    seoDescription:
      'Unlock password-protected PDFs (using your password) or strip owner print/copy restrictions into a clean unencrypted PDF — 100% locally in your browser.',
    keywords: ['unlock pdf', 'remove pdf password', 'decrypt pdf', 'remove pdf restrictions'],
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
    seoTitle: 'Online PDF Scanner Free — Camera Document Scan to Clean PDF | OpenPDF',
    seoDescription:
      'Turn phone camera photos into crisp scanned PDFs using adaptive B&W shadow removal, Magic Color enhancement, or Grayscale — 100% private in your browser.',
    keywords: ['pdf scanner', 'scan to pdf', 'camera to pdf', 'document scanner online'],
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
      'Add text boxes, highlights, rectangles, ellipses, lines, freehand ink drawings, and images onto any PDF page.',
    seoTitle: 'Edit PDF Online Free — Add Text, Highlights, Shapes & Images | OpenPDF',
    seoDescription:
      'Annotate and edit PDF pages directly in your browser. Add text callouts, whiteout boxes, highlights, shapes, freehand ink, and images with zero watermarks.',
    keywords: ['edit pdf', 'annotate pdf', 'add text to pdf', 'highlight pdf online'],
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
      'Draw, type, or upload your signature and initials, add signer name and date stamps, and place them on any PDF page.',
    seoTitle: 'Sign PDF Online Free — Draw or Upload Signature Privately | OpenPDF',
    seoDescription:
      'Sign PDF contracts and forms privately in your browser. Draw smooth touch/mouse signatures, upload signature PNGs, add date stamps, and apply to one or all pages.',
    keywords: ['sign pdf', 'electronic signature pdf', 'add signature to pdf', 'sign pdf free'],
    faqs: [
      {
        question: 'Is my signature ever uploaded or stored externally?',
        answer:
          'Never. Your drawn or uploaded signature stays strictly in local browser memory.',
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
    seoTitle: 'Add Page Numbers to PDF Free — Custom Header & Footer Numbering | OpenPDF',
    seoDescription:
      'Insert clean vector page numbers into any PDF. Choose 6 header/footer positions, "Page X of N" or Roman formats, custom font size, margins, and skip cover pages.',
    keywords: ['add page numbers to pdf', 'number pdf pages', 'pdf footer page numbers'],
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
    seoTitle: 'Add Watermark to PDF Free — Text & Logo Mosaic Watermarker | OpenPDF',
    seoDescription:
      'Stamp custom CONFIDENTIAL/DRAFT text or PNG/JPG logo watermarks onto PDF pages. Adjust opacity, rotation, diagonal placement, or full-page tile mosaic privately.',
    keywords: ['watermark pdf', 'add watermark to pdf', 'stamp confidential pdf', 'tile watermark pdf'],
    faqs: [
      {
        question: 'Can I tile a repeating watermark grid across the entire page?',
        answer:
          'Yes. Choose the "Tile" placement to repeat text or logo watermarks in an angled mosaic clipped cleanly to the page CropBox.',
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
      'Trim PDF page margins losslessly in points, millimeters, or percentages across all, odd, even, or selected pages.',
    seoTitle: 'Crop PDF Online Free — Trim PDF Margins Losslessly | OpenPDF',
    seoDescription:
      'Crop whitespace margins from PDF pages losslessly in millimeters, points, or percentages. Target all pages, odd/even mirrored spreads, or single pages in browser.',
    keywords: ['crop pdf', 'trim pdf margins', 'cut pdf margins', 'resize pdf cropbox'],
    faqs: [
      {
        question: 'Does cropping a PDF degrade vector text?',
        answer:
          'No. OpenPDF updates PDF CropBox and MediaBox geometry losslessly without rasterizing text.',
      },
      {
        question: 'Can I crop odd and even pages separately?',
        answer:
          'Yes. Filter by all, odd, even, or explicit page indices.',
      },
    ],
  },
  {
    slug: 'rotate-pdf',
    name: 'Rotate PDF',
    category: 'organize',
    description:
      'Rotate all pages, even/odd pages, portrait/landscape pages, or individual pages by 90°, 180°, or 270° losslessly.',
    seoTitle: 'Rotate PDF Online Free — Permanently Save Rotated PDF Pages | OpenPDF',
    seoDescription:
      'Rotate upside-down or sideways PDF pages by 90°, 180°, or 270° losslessly and save permanently. Filter by all, portrait, landscape, odd, or even pages.',
    keywords: ['rotate pdf', 'turn pdf sideways', 'flip pdf upside down'],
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
      'Convert HTML markup with headings, styled paragraphs, lists, code blocks, and bordered tables into multi-page vector PDFs.',
    seoTitle: 'HTML to PDF Converter Free — Render HTML & Tables to Vector PDF | OpenPDF',
    seoDescription:
      'Paste or upload HTML with headings, lists, code blocks, inline styles, and tables to generate crisp, searchable multi-page PDFs 100% client-side.',
    keywords: ['html to pdf', 'convert html to pdf', 'html table to pdf'],
    faqs: [
      {
        question: 'Is text in HTML to PDF output selectable and searchable?',
        answer:
          'Yes. OpenPDF renders true vector PDF text, code blocks, lists, and bordered tables with automatic multi-page wrapping.',
      },
      {
        question: 'Does HTML to PDF work offline in Mobile Safari?',
        answer:
          'Yes. Layout executes 100% client-side in TypeScript + pdf-lib without any server.',
      },
    ],
  },
  {
    slug: 'redact-pdf',
    name: 'Redact PDF',
    category: 'optimize-security',
    description:
      'Permanently and irreversibly destroy sensitive text and regions from PDF pages with metadata scrubbing.',
    seoTitle: 'Redact PDF Online Free — True Irreversible Client-Side Redaction | OpenPDF',
    seoDescription:
      'Search and permanently redact SSNs, names, and confidential data from PDFs in your browser. Destroys underlying text vectors on redacted pages and scrubs metadata.',
    keywords: ['redact pdf', 'black out pdf text permanently', 'remove sensitive info pdf'],
    faqs: [
      {
        question: 'Can hidden text be copied from underneath an OpenPDF redaction?',
        answer:
          'No. Redacted pages are flattened into sanitized pixel bitmaps with opaque fill burned over redaction boxes before encoding into a fresh metadata-scrubbed PDF.',
      },
      {
        question: 'Can I search and redact regex patterns across rotated pages?',
        answer:
          'Yes. OpenPDF locates literal or regex matches across 0°, 90°, 180°, and 270° rotated pages.',
      },
    ],
  },
  {
    slug: 'compare-pdf',
    name: 'Compare PDF',
    category: 'optimize-security',
    description:
      'Compare two PDF versions side-by-side with line-level text diffs, pixel-change overlays, and downloadable PDF diff reports.',
    seoTitle: 'Compare PDF Online Free — Text & Visual PDF Diff Tool | OpenPDF',
    seoDescription:
      'Compare two PDF revisions privately in your browser. Spot added/removed text lines, inspect pixel-level visual differences, and export a Comparison Report PDF.',
    keywords: ['compare pdf', 'pdf diff', 'find differences between two pdfs'],
    faqs: [
      {
        question: 'Does Compare PDF detect both text changes and visual pixel diffs?',
        answer:
          'Yes. OpenPDF computes LCS line diffs per page and generates RGBA pixel-change overlays.',
      },
      {
        question: 'Can I export a PDF summary report of all changes?',
        answer:
          'Yes. Download a multi-page Comparison Report PDF listing overall similarity and per-page additions and deletions.',
      },
    ],
  },
];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeBasePath(basePath = DEFAULT_BASE_PATH) {
  const raw = String(basePath || '/').trim();
  if (!raw || raw === '.' || raw === './') return '/';
  let normalized = raw.startsWith('/') ? raw : `/${raw}`;
  if (!normalized.endsWith('/')) normalized += '/';
  return normalized.replace(/\/{2,}/g, '/');
}

function normalizeOrigin(siteOrigin = DEFAULT_SITE_ORIGIN) {
  return String(siteOrigin || DEFAULT_SITE_ORIGIN).trim().replace(/\/+$/, '');
}

export function rewriteRelativeSubdirAssetUrls(html) {
  // Rewrite relative ./assets/... or src="./..." to ../ when inside <distDir>/<slug>/index.html
  // Leaves root-relative /JPG-To-PDF-Converter/... or https://... URLs untouched.
  return html.replace(
    /\b(src|href)=("|\')\.\/(?!\/)/g,
    '$1=$2../',
  );
}

function stripExistingSeoHeadTags(headHtml) {
  return headHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(
      /<meta\s+[^>]*name=["'](?:description|keywords|viewport|apple-mobile-web-app-title|apple-mobile-web-app-capable|mobile-web-app-capable|apple-mobile-web-app-status-bar-style|twitter:[^"']+)["'][^>]*>\s*/gi,
      '',
    )
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>\s*/gi, '')
    .replace(/<link\s+[^>]*rel=["'](?:canonical|manifest|icon|apple-touch-icon)["'][^>]*>\s*/gi, '')
    .replace(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(/<script\s+[^>]*id=["']openpdf-initial-tool["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');
}

function stripExistingNoscriptSeoBlock(bodyHtml) {
  return bodyHtml.replace(
    /<noscript\s+id=["']openpdf-seo-directory["']>[\s\S]*?<\/noscript>\s*/gi,
    '',
  );
}

function buildJsonLdGraph({ tool, canonicalUrl, homeUrl }) {
  const webAppNode = {
    '@type': 'WebApplication',
    name: tool ? `${tool.name} — OpenPDF` : 'OpenPDF — Free Online PDF Tools',
    url: canonicalUrl,
    description: tool ? tool.seoDescription : HOME_PAGE_SEO.description,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Any (Web Browser — Desktop, iOS Safari, Android)',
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
      '100% Client-Side In-Browser Processing',
      'Zero Server Uploads',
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

  const graph = [webAppNode, faqNode];

  if (tool) {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'OpenPDF',
          item: homeUrl,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: tool.name,
          item: canonicalUrl,
        },
      ],
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function buildNoscriptHtml({ tool, basePath }) {
  const heading = tool ? `${tool.name} — Free Private Browser PDF Tool` : HOME_PAGE_SEO.h1;
  const summary = tool ? tool.seoDescription : HOME_PAGE_SEO.description;
  const faqs = tool ? tool.faqs : HOME_PAGE_SEO.faqs;

  const toolLinksHtml = SEO_TOOL_CATALOG.map(
    (item) =>
      `<li><a href="${escapeHtml(`${basePath}${item.slug}/`)}"><strong>${escapeHtml(item.name)}</strong></a> — ${escapeHtml(item.description)}</li>`,
  ).join('\n          ');

  const faqHtml = faqs
    .map(
      (f) =>
        `<details><summary>${escapeHtml(f.question)}</summary><p>${escapeHtml(f.answer)}</p></details>`,
    )
    .join('\n        ');

  return `<noscript id="openpdf-seo-directory">
      <header>
        <nav aria-label="OpenPDF Tools Directory">
          <a href="${escapeHtml(basePath)}">OpenPDF Home</a>
        </nav>
      </header>
      <main>
        <h1>${escapeHtml(heading)}</h1>
        <p>${escapeHtml(summary)}</p>
        <section aria-label="Core Privacy Guarantees">
          <h2>Why OpenPDF?</h2>
          <ul>
            <li>100% Free Forever — Unlimited Files &amp; Pages</li>
            <li>No Sign-Ups, No Ads, No Watermarks Added Behind Your Back</li>
            <li>100% Client-Side In-Browser Processing — Zero Server Uploads</li>
          </ul>
        </section>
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
    </noscript>`;
}

function injectSeoIntoHtmlTemplate(rawTemplateHtml, { tool, siteOrigin, basePath, isSubdirRoute }) {
  let html = isSubdirRoute
    ? rewriteRelativeSubdirAssetUrls(rawTemplateHtml)
    : rawTemplateHtml;

  const title = tool ? tool.seoTitle : HOME_PAGE_SEO.title;
  const description = tool ? tool.seoDescription : HOME_PAGE_SEO.description;
  const keywords = tool
    ? tool.keywords.join(', ')
    : 'openpdf, free pdf tools, merge pdf, split pdf, compress pdf, jpg to pdf, pdf to jpg, edit pdf, sign pdf, redact pdf, client-side pdf';
  const homeUrl = `${siteOrigin}${basePath}`;
  const canonicalUrl = tool ? `${siteOrigin}${basePath}${tool.slug}/` : homeUrl;
  const ogImageUrl = `${siteOrigin}${basePath}og-openpdf.svg`;
  const faviconHref = `${basePath}favicon.svg`;
  const appleTouchIconHref = `${basePath}apple-touch-icon.png`;
  const manifestHref = `${basePath}manifest.webmanifest`;

  const jsonLd = buildJsonLdGraph({ tool, canonicalUrl, homeUrl });
  const jsonLdScript = `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;
  const initialToolScript = tool
    ? `\n    <script id="openpdf-initial-tool">window.__OPENPDF_INITIAL_TOOL__ = ${JSON.stringify(tool.slug)};</script>`
    : '';

  const headBlock = [
    `<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />`,
    `<meta name="apple-mobile-web-app-title" content="OpenPDF" />`,
    `<meta name="apple-mobile-web-app-capable" content="yes" />`,
    `<meta name="mobile-web-app-capable" content="yes" />`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default" />`,
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="keywords" content="${escapeHtml(keywords)}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<link rel="icon" type="image/svg+xml" href="${escapeHtml(faviconHref)}" />`,
    `<link rel="apple-touch-icon" sizes="180x180" href="${escapeHtml(appleTouchIconHref)}" />`,
    `<link rel="manifest" href="${escapeHtml(manifestHref)}" />`,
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
  ].join('\n    ');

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

  html = stripExistingNoscriptSeoBlock(html);
  const noscriptBlock = buildNoscriptHtml({ tool, basePath });
  const bodyCloseIdx = html.search(/<\/body>/i);
  if (bodyCloseIdx >= 0) {
    html =
      html.slice(0, bodyCloseIdx) +
      '\n    ' +
      noscriptBlock +
      '\n  ' +
      html.slice(bodyCloseIdx);
  } else {
    html += '\n' + noscriptBlock;
  }

  return html;
}

export function buildSitemapXml(
  siteOrigin = DEFAULT_SITE_ORIGIN,
  basePath = DEFAULT_BASE_PATH,
  lastmodDate = new Date().toISOString().slice(0, 10),
) {
  const origin = normalizeOrigin(siteOrigin);
  const base = normalizeBasePath(basePath);
  const entries = [
    { loc: `${origin}${base}`, priority: '1.0' },
    ...SEO_TOOL_CATALOG.map((tool) => ({
      loc: `${origin}${base}${tool.slug}/`,
      priority: '0.9',
    })),
  ];

  const urlNodes = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeHtml(entry.loc)}</loc>
    <lastmod>${escapeHtml(lastmodDate)}</lastmod>
    <changefreq>weekly</changefreq>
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

Sitemap: ${origin}${base}sitemap.xml
`;
}

export function generateSeoPages(
  distDirOrOptions,
  siteOriginArg = DEFAULT_SITE_ORIGIN,
  basePathArg = DEFAULT_BASE_PATH,
) {
  const opts =
    typeof distDirOrOptions === 'object' && distDirOrOptions !== null
      ? distDirOrOptions
      : {
          distDir: distDirOrOptions,
          siteOrigin: siteOriginArg,
          basePath: basePathArg,
        };

  const resolvedDistDir = path.resolve(opts.distDir || 'dist');
  const siteOrigin = normalizeOrigin(opts.siteOrigin ?? DEFAULT_SITE_ORIGIN);
  const basePath = normalizeBasePath(opts.basePath ?? DEFAULT_BASE_PATH);

  const rootIndexPath = path.join(resolvedDistDir, 'index.html');
  if (!fs.existsSync(rootIndexPath)) {
    throw new Error(`generateSeoPages: missing base template at ${rootIndexPath}`);
  }

  const baseTemplateHtml = fs.readFileSync(rootIndexPath, 'utf8');

  // 1. Enrich root dist/index.html (preserving root-level asset paths without ../ rewriting)
  const enrichedRootHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
    tool: null,
    siteOrigin,
    basePath,
    isSubdirRoute: false,
  });
  fs.writeFileSync(rootIndexPath, enrichedRootHtml, 'utf8');

  // 2. Copy enriched root index.html to 404.html & ensure .nojekyll exists for GitHub Pages
  const notFoundPath = path.join(resolvedDistDir, '404.html');
  fs.writeFileSync(notFoundPath, enrichedRootHtml, 'utf8');
  fs.writeFileSync(path.join(resolvedDistDir, '.nojekyll'), '', 'utf8');

  // 3. Generate static <distDir>/<slug>/index.html for all 17 OpenPDF tools
  const generatedToolPages = [];
  for (const tool of SEO_TOOL_CATALOG) {
    const slugDir = path.join(resolvedDistDir, tool.slug);
    fs.mkdirSync(slugDir, { recursive: true });
    const toolHtml = injectSeoIntoHtmlTemplate(baseTemplateHtml, {
      tool,
      siteOrigin,
      basePath,
      isSubdirRoute: true,
    });
    const outPath = path.join(slugDir, 'index.html');
    fs.writeFileSync(outPath, toolHtml, 'utf8');
    generatedToolPages.push(outPath);
  }

  // 4. Generate sitemap.xml & robots.txt
  const sitemapPath = path.join(resolvedDistDir, 'sitemap.xml');
  const robotsPath = path.join(resolvedDistDir, 'robots.txt');
  fs.writeFileSync(sitemapPath, buildSitemapXml(siteOrigin, basePath), 'utf8');
  fs.writeFileSync(robotsPath, buildRobotsTxt(siteOrigin, basePath), 'utf8');

  // 5. Rewrite dist/manifest.webmanifest (if present) with base-aware paths
  const manifestDistPath = path.join(resolvedDistDir, 'manifest.webmanifest');
  if (fs.existsSync(manifestDistPath)) {
    const rawManifest = JSON.parse(fs.readFileSync(manifestDistPath, 'utf8'));
    const toBaseHref = (p) => `${basePath}${String(p || '').replace(/^\/+/, '')}`;
    rawManifest.id = basePath;
    rawManifest.start_url = basePath;
    rawManifest.scope = basePath;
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
    fs.writeFileSync(manifestDistPath, `${JSON.stringify(rawManifest, null, 2)}\n`, 'utf8');
  }

  // 6. Build deterministic content-hashed Offline Service Worker (`dist/sw.js`)
  const swResult = generateOfflineServiceWorker(resolvedDistDir, basePath);

  return {
    distDir: resolvedDistDir,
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

const isCliEntrypoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntrypoint) {
  const cliDistDir = process.argv[2] || 'dist';
  const cliBasePath = process.argv[4] || process.env.VITE_BASE_PATH || '/';
  const cliOrigin =
    process.argv[3] ||
    process.env.OPENPDF_SITE_ORIGIN ||
    resolveDefaultSiteOrigin(cliBasePath);
  const result = generateSeoPages(cliDistDir, cliOrigin, cliBasePath);
  console.log(
    `[OpenPDF SEO + PWA] Enriched index.html + 404.html, ${result.toolCount} static tool routes, sitemap.xml, robots.txt, and ${result.cacheName} (${result.precacheUrls.length} precached URLs) in ${result.distDir}`,
  );
}
