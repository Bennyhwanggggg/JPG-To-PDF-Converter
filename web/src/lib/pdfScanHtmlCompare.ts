import {
  PDFDocument,
  PDFFont,
  PDFPage,
  StandardFonts,
  rgb,
} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { toWinAnsiSafe } from './openpdfCatalog';

let pdfJsWorkerReady = false;

function getPdfJs(): typeof pdfjsLib {
  if (
    !pdfJsWorkerReady &&
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
        'pdfjs-dist/build/pdf.worker.min.mjs',
        import.meta.url,
      ).toString();
      pdfJsWorkerReady = true;
    } catch {
      // Non-Vite environment fallback
    }
  }
  return pdfjsLib;
}

// ============================================================================
// 1. Camera Scanner Enhancement Filters (Pure Typed-Array, Zero DOM Needed)
// ============================================================================

export type ScanFilterMode = 'original' | 'magic-color' | 'grayscale' | 'bw-document';

function computePercentileFromHist(hist: Uint32Array, total: number, fraction: number): number {
  const target = Math.max(0, Math.min(total - 1, Math.floor(total * fraction)));
  let cumulative = 0;
  for (let i = 0; i < 256; i++) {
    cumulative += hist[i];
    if (cumulative > target) return i;
  }
  return 255;
}

export function enhanceScanRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  filter: ScanFilterMode,
): Uint8ClampedArray {
  if (
    !rgba ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4
  ) {
    throw new Error(
      `Invalid RGBA scan buffer: expected ${width * height * 4} bytes for ${width}x${height}, received ${rgba?.length ?? 0}.`,
    );
  }
  const expectedLen = width * height * 4;

  const out = new Uint8ClampedArray(expectedLen);
  if (filter === 'original') {
    out.set(rgba.subarray(0, expectedLen));
    return out;
  }

  const pixelCount = width * height;
  const lum = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const l = Math.round(0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2]);
    lum[i] = l;
    hist[l]++;
  }

  if (filter === 'grayscale') {
    const low = computePercentileFromHist(hist, pixelCount, 0.02);
    const high = computePercentileFromHist(hist, pixelCount, 0.98);
    const span = high > low ? high - low : 255;
    const base = high > low ? low : 0;

    for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
      const stretched = Math.max(0, Math.min(255, Math.round(((lum[i] - base) * 255) / span)));
      out[p] = stretched;
      out[p + 1] = stretched;
      out[p + 2] = stretched;
      out[p + 3] = rgba[p + 3];
    }
    return out;
  }

  if (filter === 'magic-color') {
    const p2 = computePercentileFromHist(hist, pixelCount, 0.02);
    const p96 = computePercentileFromHist(hist, pixelCount, 0.96);
    const span = p96 > p2 + 4 ? p96 - p2 : 255;
    const low = p96 > p2 + 4 ? p2 : 0;

    for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      const origL = lum[i];

      let normL = Math.max(0, Math.min(1, (origL - low) / span));
      // Paper-white background brightening curve for high-luminance background tones
      if (normL > 0.84) {
        const t = (normL - 0.84) / 0.16;
        normL = normL + (1 - normL) * (t * t * 0.85);
      }
      const targetL = normL * 255;

      // Preserve hue & boost ink saturation while snapping low-chroma paper toward crisp white
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const satBoost = normL > 0.88 && chroma < 26 ? 0.25 : 1.3;
      const gain = origL > 2 ? targetL / origL : 1;

      const mid = targetL;
      const nr = mid + (r * gain - mid) * satBoost;
      const ng = mid + (g * gain - mid) * satBoost;
      const nb = mid + (b * gain - mid) * satBoost;

      out[p] = Math.max(0, Math.min(255, Math.round(nr)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round(ng)));
      out[p + 2] = Math.max(0, Math.min(255, Math.round(nb)));
      out[p + 3] = rgba[p + 3];
    }
    return out;
  }

  // 'bw-document': Fast O(1)-per-pixel Integral-Image Local Adaptive Threshold (Bradley-Roth / Sauvola)
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));

  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRow = (y - 1) * width;
    const curOff = y * stride;
    const prevOff = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      rowSum += lum[srcRow + (x - 1)];
      integral[curOff + x] = integral[prevOff + x] + rowSum;
    }
  }

  const radius = Math.max(8, Math.round(Math.min(width, height) / 16));
  const sensitivity = 0.88;
  const bias = 5;

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    const rowOff0 = y0 * stride;
    const rowOff1 = y1 * stride;

    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const count = (x1 - x0) * (y1 - y0);
      const sum =
        integral[rowOff1 + x1] -
        integral[rowOff0 + x1] -
        integral[rowOff1 + x0] +
        integral[rowOff0 + x0];
      const mean = sum / count;

      const idx = y * width + x;
      const isInk = lum[idx] < mean * sensitivity - bias;
      const val = isInk ? 0 : 255;
      const p = idx * 4;
      out[p] = val;
      out[p + 1] = val;
      out[p + 2] = val;
      out[p + 3] = 255;
    }
  }

  return out;
}

// ============================================================================
// 2. Client-Side HTML -> Vector PDF Layout Engine
// ============================================================================

export interface ConvertHtmlToPdfOptions {
  pageSize?: 'a4' | 'letter';
  orientation?: 'portrait' | 'landscape';
  marginPt?: number;
  title?: string;
}

interface Rgb01 {
  r: number;
  g: number;
  b: number;
}

interface ComputedTextStyle {
  bold: boolean;
  italic: boolean;
  code: boolean;
  underline: boolean;
  fontSize: number;
  color: Rgb01;
  bgColor: Rgb01 | null;
  textAlign: 'left' | 'center' | 'right';
  linkHref?: string;
}

interface InlineRun {
  text: string;
  bold: boolean;
  italic: boolean;
  code: boolean;
  underline: boolean;
  fontSize: number;
  color: Rgb01;
  bgColor: Rgb01 | null;
}

interface SimpleAstElement {
  kind: 'element';
  tag: string;
  attrs: Record<string, string>;
  children: SimpleAstNode[];
}

interface SimpleAstText {
  kind: 'text';
  value: string;
}

type SimpleAstNode = SimpleAstElement | SimpleAstText;

const NAMED_CSS_COLORS: Record<string, string> = {
  black: '#000000',
  white: '#ffffff',
  red: '#dc2626',
  crimson: '#dc143c',
  darkred: '#991b1b',
  blue: '#2563eb',
  navy: '#1e3a8a',
  darkblue: '#1e40af',
  green: '#16a34a',
  darkgreen: '#166534',
  emerald: '#059669',
  teal: '#0d9488',
  cyan: '#0891b2',
  yellow: '#eab308',
  gold: '#ca8a04',
  orange: '#ea580c',
  purple: '#7c3aed',
  violet: '#8b5cf6',
  pink: '#db2777',
  gray: '#6b7280',
  grey: '#6b7280',
  darkgray: '#374151',
  darkgrey: '#374151',
  lightgray: '#e5e7eb',
  lightgrey: '#e5e7eb',
  slate: '#475569',
  brown: '#92400e',
};

function parseCssColor(raw: string | undefined): Rgb01 | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (!val || val === 'transparent' || val === 'inherit' || val === 'initial' || val === 'none') {
    return null;
  }
  const hexCandidate = NAMED_CSS_COLORS[val] ?? val;
  if (hexCandidate.startsWith('#')) {
    const clean = hexCandidate.slice(1);
    if (/^[0-9a-f]{3}$/.test(clean)) {
      return {
        r: parseInt(clean[0] + clean[0], 16) / 255,
        g: parseInt(clean[1] + clean[1], 16) / 255,
        b: parseInt(clean[2] + clean[2], 16) / 255,
      };
    }
    if (/^[0-9a-f]{6}$/.test(clean)) {
      return {
        r: parseInt(clean.slice(0, 2), 16) / 255,
        g: parseInt(clean.slice(2, 4), 16) / 255,
        b: parseInt(clean.slice(4, 6), 16) / 255,
      };
    }
  }
  const rgbMatch = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return {
      r: Math.min(255, Number(rgbMatch[1])) / 255,
      g: Math.min(255, Number(rgbMatch[2])) / 255,
      b: Math.min(255, Number(rgbMatch[3])) / 255,
    };
  }
  return null;
}

function safeCodePointToChar(cp: number): string {
  if (!Number.isFinite(cp) || cp < 1 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
    return '\uFFFD';
  }
  try {
    return String.fromCodePoint(cp);
  } catch {
    return '\uFFFD';
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&rarr;/gi, '→')
    .replace(/&larr;/gi, '←')
    .replace(/&bull;/gi, '•')
    .replace(/&copy;/gi, '©')
    .replace(/&reg;/gi, '®')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePointToChar(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePointToChar(parseInt(dec, 10)));
}

const MAX_AST_DEPTH = 96;

function parseHtmlToAst(html: string): SimpleAstElement {
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const dom = parser.parseFromString(html, 'text/html');
    const convertDomNode = (node: Node, depth: number): SimpleAstNode | null => {
      if (node.nodeType === 3) {
        return { kind: 'text', value: node.nodeValue ?? '' };
      }
      if (node.nodeType === 1) {
        const el = node as Element;
        const tag = el.tagName.toLowerCase();
        const attrs: Record<string, string> = {};
        for (let i = 0; i < el.attributes.length; i++) {
          const a = el.attributes[i];
          attrs[a.name.toLowerCase()] = a.value;
        }
        const children: SimpleAstNode[] = [];
        if (depth < MAX_AST_DEPTH) {
          for (let i = 0; i < el.childNodes.length; i++) {
            const converted = convertDomNode(el.childNodes[i], depth + 1);
            if (converted) children.push(converted);
          }
        } else {
          const flatText = el.textContent ?? '';
          if (flatText) children.push({ kind: 'text', value: flatText });
        }
        return { kind: 'element', tag, attrs, children };
      }
      return null;
    };
    const rootConverted = convertDomNode(dom.documentElement, 0);
    if (rootConverted && rootConverted.kind === 'element') {
      return rootConverted;
    }
  }

  // Lightweight fallback tokenizer when DOMParser is unavailable
  const root: SimpleAstElement = { kind: 'element', tag: 'html', attrs: {}, children: [] };
  const stack: SimpleAstElement[] = [root];
  const voidTags = new Set(['br', 'hr', 'img', 'meta', 'link', 'input', 'col', 'source']);
  const cleaned = html.replace(/<!--[\s\S]*?-->/g, '');
  const tokenRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(cleaned)) !== null) {
    if (m[3] !== undefined) {
      stack[stack.length - 1].children.push({
        kind: 'text',
        value: decodeHtmlEntities(m[3]),
      });
      continue;
    }
    const rawFull = m[0];
    const tag = m[1].toLowerCase();
    const attrPart = m[2] ?? '';
    const isClosing = rawFull.startsWith('</');
    const isSelfClosing = rawFull.endsWith('/>') || voidTags.has(tag);

    if (isClosing) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const attrs: Record<string, string> = {};
    const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(attrPart)) !== null) {
      attrs[am[1].toLowerCase()] = decodeHtmlEntities(am[2] ?? am[3] ?? am[4] ?? '');
    }

    const elem: SimpleAstElement = { kind: 'element', tag, attrs, children: [] };
    stack[stack.length - 1].children.push(elem);
    if (!isSelfClosing && stack.length < MAX_AST_DEPTH) {
      stack.push(elem);
    }
  }

  return root;
}

function parseStyleDeclarations(cssText: string): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of cssText.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    const val = part.slice(colon + 1).trim();
    if (prop && val) {
      map[prop] = val.replace(/\s*!important\s*$/i, '');
    }
  }
  return map;
}

function collectStylesheetRules(root: SimpleAstElement): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  const visit = (node: SimpleAstNode) => {
    if (node.kind !== 'element') return;
    if (node.tag === 'style') {
      const css = node.children
        .map((c) => (c.kind === 'text' ? c.value : ''))
        .join('\n')
        .replace(/\/\*[\s\S]*?\*\//g, '');
      const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
      let m: RegExpExecArray | null;
      while ((m = ruleRe.exec(css)) !== null) {
        const selectors = m[1].split(',').map((s) => s.trim().toLowerCase());
        const decls = parseStyleDeclarations(m[2]);
        for (const sel of selectors) {
          if (!sel) continue;
          rules.set(sel, { ...(rules.get(sel) ?? {}), ...decls });
        }
      }
      return;
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  return rules;
}

function extractTitleFromAst(root: SimpleAstElement): string | undefined {
  let found: string | undefined;
  const visit = (node: SimpleAstNode) => {
    if (found || node.kind !== 'element') return;
    if (node.tag === 'title') {
      found = node.children
        .map((c) => (c.kind === 'text' ? c.value : ''))
        .join('')
        .trim();
      return;
    }
    for (const c of node.children) visit(c);
  };
  visit(root);
  return found;
}

function parseCssFontSizePt(val: string | undefined, parentSize: number): number | null {
  if (!val) return null;
  const clean = val.trim().toLowerCase();
  const pxMatch = clean.match(/^([\d.]+)px$/);
  if (pxMatch) {
    const num = Number(pxMatch[1]);
    return Number.isFinite(num) ? Math.max(6, Math.min(72, num * 0.75)) : null;
  }
  const ptMatch = clean.match(/^([\d.]+)pt$/);
  if (ptMatch) {
    const num = Number(ptMatch[1]);
    return Number.isFinite(num) ? Math.max(6, Math.min(72, num)) : null;
  }
  const emMatch = clean.match(/^([\d.]+)r?em$/);
  if (emMatch) {
    const num = Number(emMatch[1]);
    return Number.isFinite(num) ? Math.max(6, Math.min(72, num * parentSize)) : null;
  }
  return null;
}

export async function convertHtmlToPdfBytes(
  html: string,
  options?: ConvertHtmlToPdfOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    italic: await doc.embedFont(StandardFonts.HelveticaOblique),
    boldItalic: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
    monoBold: await doc.embedFont(StandardFonts.CourierBold),
  };

  const pickFont = (style: { bold: boolean; italic: boolean; code: boolean }): PDFFont => {
    if (style.code) return style.bold ? fonts.monoBold : fonts.mono;
    if (style.bold && style.italic) return fonts.boldItalic;
    if (style.bold) return fonts.bold;
    if (style.italic) return fonts.italic;
    return fonts.regular;
  };

  const baseDims: [number, number] =
    options?.pageSize === 'letter' ? [612, 792] : [595.28, 841.89];
  const isLandscape = options?.orientation === 'landscape';
  const pageWidth = isLandscape ? baseDims[1] : baseDims[0];
  const pageHeight = isLandscape ? baseDims[0] : baseDims[1];
  const rawMarginPt = options?.marginPt;
  const marginPt =
    typeof rawMarginPt === 'number' && Number.isFinite(rawMarginPt)
      ? Math.max(18, Math.min(120, rawMarginPt))
      : 44;
  const contentWidth = Math.max(80, pageWidth - marginPt * 2);

  const safeHtml = typeof html === 'string' ? html : '';
  const ast = parseHtmlToAst(safeHtml);
  const styleRules = collectStylesheetRules(ast);
  const docTitle = options?.title ?? extractTitleFromAst(ast) ?? 'OpenPDF HTML Document';
  doc.setTitle(toWinAnsiSafe(docTitle, fonts.regular));
  doc.setProducer('OpenPDF');
  doc.setCreator('OpenPDF');

  let currentPage: PDFPage = doc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - marginPt;

  const newPage = () => {
    currentPage = doc.addPage([pageWidth, pageHeight]);
    cursorY = pageHeight - marginPt;
  };

  const ensureVerticalSpace = (neededPt: number) => {
    if (cursorY - neededPt < marginPt && cursorY < pageHeight - marginPt - 1) {
      newPage();
    }
  };

  const resolveElementStyle = (
    el: SimpleAstElement,
    parent: ComputedTextStyle,
  ): ComputedTextStyle => {
    const next: ComputedTextStyle = {
      ...parent,
      color: { ...parent.color },
    };

    const tag = el.tag;
    const headingSizes: Record<string, number> = {
      h1: 22,
      h2: 17.5,
      h3: 14.5,
      h4: 12.5,
      h5: 11,
      h6: 10,
    };
    if (headingSizes[tag]) {
      next.fontSize = headingSizes[tag];
      next.bold = true;
    }
    if (tag === 'strong' || tag === 'b' || tag === 'th') next.bold = true;
    if (tag === 'em' || tag === 'i' || tag === 'blockquote') next.italic = true;
    if (tag === 'code' || tag === 'pre' || tag === 'kbd' || tag === 'samp') {
      next.code = true;
      if (tag === 'code') next.fontSize = Math.max(8.5, parent.fontSize * 0.92);
    }
    if (tag === 'a') {
      next.color = { r: 0.15, g: 0.39, b: 0.92 };
      next.underline = true;
      next.linkHref = el.attrs.href;
    }
    if (tag === 'mark') {
      next.bgColor = { r: 0.99, g: 0.94, b: 0.54 };
    }
    if (tag === 'small') {
      next.fontSize = Math.max(8, parent.fontSize * 0.85);
    }

    // Merge stylesheet rules by tag, .class, #id + inline style attribute
    const mergedDecls: Record<string, string> = {
      ...(styleRules.get(tag) ?? {}),
    };
    if (el.attrs.class) {
      for (const cls of el.attrs.class.split(/\s+/).filter(Boolean)) {
        Object.assign(mergedDecls, styleRules.get(`.${cls.toLowerCase()}`) ?? {});
      }
    }
    if (el.attrs.id) {
      Object.assign(mergedDecls, styleRules.get(`#${el.attrs.id.toLowerCase()}`) ?? {});
    }
    if (el.attrs.align) {
      mergedDecls['text-align'] = el.attrs.align.toLowerCase();
    }
    if (el.attrs.style) {
      Object.assign(mergedDecls, parseStyleDeclarations(el.attrs.style));
    }

    const parsedColor = parseCssColor(mergedDecls.color);
    if (parsedColor) next.color = parsedColor;

    const parsedBg = parseCssColor(mergedDecls['background-color'] ?? mergedDecls.background);
    if (parsedBg) next.bgColor = parsedBg;

    const align = mergedDecls['text-align']?.toLowerCase();
    if (align === 'left' || align === 'center' || align === 'right') {
      next.textAlign = align;
    }

    const weight = mergedDecls['font-weight']?.toLowerCase();
    if (weight === 'bold' || Number(weight) >= 600) next.bold = true;
    else if (weight === 'normal' || Number(weight) === 400) next.bold = false;

    const fStyle = mergedDecls['font-style']?.toLowerCase();
    if (fStyle === 'italic' || fStyle === 'oblique') next.italic = true;

    const parsedSize = parseCssFontSizePt(mergedDecls['font-size'], next.fontSize);
    if (parsedSize !== null) next.fontSize = parsedSize;

    return next;
  };

  interface StyledToken {
    text: string;
    isNewline?: boolean;
    style: InlineRun;
  }

  const collectInlineTokens = (
    nodes: readonly SimpleAstNode[],
    style: ComputedTextStyle,
    out: StyledToken[],
  ) => {
    for (const node of nodes) {
      if (node.kind === 'text') {
        const collapsed = node.value.replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ');
        if (!collapsed) continue;
        const parts = collapsed.split(/( +)/).filter((s) => s.length > 0);
        for (const p of parts) {
          out.push({
            text: p,
            style: {
              text: p,
              bold: style.bold,
              italic: style.italic,
              code: style.code,
              underline: style.underline,
              fontSize: style.fontSize,
              color: style.color,
              bgColor: style.bgColor,
            },
          });
        }
        continue;
      }

      const tag = node.tag;
      if (tag === 'script' || tag === 'style' || tag === 'head' || tag === 'noscript') continue;
      if (tag === 'br') {
        out.push({
          text: '\n',
          isNewline: true,
          style: {
            text: '',
            bold: style.bold,
            italic: style.italic,
            code: style.code,
            underline: style.underline,
            fontSize: style.fontSize,
            color: style.color,
            bgColor: style.bgColor,
          },
        });
        continue;
      }

      const childStyle = resolveElementStyle(node, style);
      collectInlineTokens(node.children, childStyle, out);
    }
  };

  interface WrappedLineItem {
    safeText: string;
    width: number;
    font: PDFFont;
    style: InlineRun;
  }

  const wrapInlineTokens = (tokens: readonly StyledToken[], maxWidth: number): WrappedLineItem[][] => {
    const lines: WrappedLineItem[][] = [];
    let currentLine: WrappedLineItem[] = [];
    let currentW = 0;

    const flushLine = () => {
      // Trim trailing whitespace items
      while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].safeText)) {
        currentLine.pop();
      }
      lines.push(currentLine);
      currentLine = [];
      currentW = 0;
    };

    for (const tok of tokens) {
      if (tok.isNewline) {
        flushLine();
        continue;
      }
      const font = pickFont(tok.style);
      const safe = toWinAnsiSafe(tok.text, font);
      if (!safe) continue;

      if (currentLine.length === 0 && /^\s+$/.test(safe)) {
        continue;
      }

      const w = font.widthOfTextAtSize(safe, tok.style.fontSize);
      if (currentW + w <= maxWidth) {
        currentLine.push({ safeText: safe, width: w, font, style: tok.style });
        currentW += w;
        continue;
      }

      if (currentLine.length > 0) {
        flushLine();
        if (/^\s+$/.test(safe)) continue;
      }

      // If single token still exceeds maxWidth, split character-by-character cleanly
      if (w > maxWidth) {
        let chunk = '';
        let chunkW = 0;
        for (const ch of safe) {
          const chW = font.widthOfTextAtSize(ch, tok.style.fontSize);
          if (chunk.length > 0 && chunkW + chW > maxWidth) {
            currentLine.push({ safeText: chunk, width: chunkW, font, style: tok.style });
            flushLine();
            chunk = ch;
            chunkW = chW;
          } else {
            chunk += ch;
            chunkW += chW;
          }
        }
        if (chunk.length > 0) {
          currentLine.push({ safeText: chunk, width: chunkW, font, style: tok.style });
          currentW = chunkW;
        }
      } else {
        currentLine.push({ safeText: safe, width: w, font, style: tok.style });
        currentW = w;
      }
    }

    if (currentLine.length > 0) {
      flushLine();
    }

    return lines;
  };

  const renderWrappedBlock = (
    tokens: readonly StyledToken[],
    xLeft: number,
    availWidth: number,
    blockStyle: ComputedTextStyle,
    opts?: { spaceBefore?: number; spaceAfter?: number; quoteBar?: boolean; bulletPrefix?: string },
  ) => {
    const lines = wrapInlineTokens(tokens, availWidth);
    if (lines.length === 0 && !opts?.bulletPrefix) return;

    if (opts?.spaceBefore) {
      cursorY -= opts.spaceBefore;
    }

    const effectiveLines =
      lines.length > 0
        ? lines
        : [
            [
              {
                safeText: '',
                width: 0,
                font: fonts.regular,
                style: {
                  text: '',
                  bold: false,
                  italic: false,
                  code: false,
                  underline: false,
                  fontSize: blockStyle.fontSize,
                  color: blockStyle.color,
                  bgColor: null,
                },
              },
            ],
          ];

    for (let li = 0; li < effectiveLines.length; li++) {
      const lineItems = effectiveLines[li];
      const maxFontSize = lineItems.reduce(
        (acc, it) => Math.max(acc, it.style.fontSize),
        blockStyle.fontSize,
      );
      const lineHeight = maxFontSize * 1.38;
      ensureVerticalSpace(lineHeight + 4);

      if (blockStyle.bgColor) {
        currentPage.drawRectangle({
          x: xLeft - 3,
          y: cursorY - lineHeight + 2,
          width: availWidth + 6,
          height: lineHeight,
          color: rgb(blockStyle.bgColor.r, blockStyle.bgColor.g, blockStyle.bgColor.b),
        });
      }

      if (opts?.quoteBar) {
        currentPage.drawRectangle({
          x: xLeft - 10,
          y: cursorY - lineHeight + 2,
          width: 3,
          height: lineHeight,
          color: rgb(0.58, 0.64, 0.72),
        });
      }

      if (li === 0 && opts?.bulletPrefix) {
        const safePrefix = toWinAnsiSafe(opts.bulletPrefix, fonts.bold);
        currentPage.drawText(safePrefix, {
          x: xLeft - 16,
          y: cursorY - maxFontSize,
          size: blockStyle.fontSize,
          font: fonts.bold,
          color: rgb(blockStyle.color.r, blockStyle.color.g, blockStyle.color.b),
        });
      }

      const lineTotalW = lineItems.reduce((s, it) => s + it.width, 0);
      let drawX = xLeft;
      if (blockStyle.textAlign === 'center') {
        drawX = xLeft + Math.max(0, (availWidth - lineTotalW) / 2);
      } else if (blockStyle.textAlign === 'right') {
        drawX = xLeft + Math.max(0, availWidth - lineTotalW);
      }

      const baselineY = cursorY - maxFontSize;
      for (const seg of lineItems) {
        if (!seg.safeText) continue;
        if (seg.style.bgColor && seg.style.bgColor !== blockStyle.bgColor) {
          currentPage.drawRectangle({
            x: drawX,
            y: baselineY - 2,
            width: seg.width,
            height: seg.style.fontSize * 1.2,
            color: rgb(seg.style.bgColor.r, seg.style.bgColor.g, seg.style.bgColor.b),
          });
        }
        currentPage.drawText(seg.safeText, {
          x: drawX,
          y: baselineY,
          size: seg.style.fontSize,
          font: seg.font,
          color: rgb(seg.style.color.r, seg.style.color.g, seg.style.color.b),
        });
        if (seg.style.underline) {
          currentPage.drawLine({
            start: { x: drawX, y: baselineY - 1.5 },
            end: { x: drawX + seg.width, y: baselineY - 1.5 },
            thickness: 0.7,
            color: rgb(seg.style.color.r, seg.style.color.g, seg.style.color.b),
          });
        }
        drawX += seg.width;
      }

      cursorY -= lineHeight;
    }

    if (opts?.spaceAfter) {
      cursorY -= opts.spaceAfter;
    }
  };

  const renderPreBlock = (el: SimpleAstElement, style: ComputedTextStyle, xLeft: number, availWidth: number) => {
    const extractRawText = (n: SimpleAstNode): string => {
      if (n.kind === 'text') return n.value;
      if (n.tag === 'br') return '\n';
      return n.children.map(extractRawText).join('');
    };
    const rawCode = extractRawText(el).replace(/^\n+|\n+$/g, '');
    const codeLines = rawCode.split(/\r?\n/);
    const monoFont = fonts.mono;
    const fSize = Math.max(8, Math.min(11, style.fontSize * 0.9));
    const lineH = fSize * 1.4;
    const padX = 8;

    cursorY -= 4;
    for (const rawLine of codeLines) {
      const safeLine = toWinAnsiSafe(rawLine, monoFont);
      const wrappedChunks: string[] = [];
      if (!safeLine) {
        wrappedChunks.push('');
      } else {
      let buf = '';
      let bufW = 0;
      for (const ch of safeLine) {
        const chW = monoFont.widthOfTextAtSize(ch, fSize);
        if (buf && bufW + chW > availWidth - padX * 2) {
          wrappedChunks.push(buf);
          buf = ch;
          bufW = chW;
        } else {
          buf += ch;
          bufW += chW;
        }
      }
      if (buf) wrappedChunks.push(buf);
      }

      for (const chunk of wrappedChunks) {
        ensureVerticalSpace(lineH + 4);
        currentPage.drawRectangle({
          x: xLeft,
          y: cursorY - lineH + 2,
          width: availWidth,
          height: lineH,
          color: rgb(0.95, 0.96, 0.98),
          borderColor: rgb(0.86, 0.89, 0.93),
          borderWidth: 0.4,
        });
        if (chunk) {
          currentPage.drawText(chunk, {
            x: xLeft + padX,
            y: cursorY - fSize - 1,
            size: fSize,
            font: monoFont,
            color: rgb(0.12, 0.16, 0.23),
          });
        }
        cursorY -= lineH;
      }
    }
    cursorY -= 6;
  };

  interface TableRowData {
    isHeader: boolean;
    cells: Array<{ el: SimpleAstElement; isHeader: boolean }>;
  }

  const collectTableRows = (tableEl: SimpleAstElement): TableRowData[] => {
    const rows: TableRowData[] = [];
    const walkSection = (node: SimpleAstElement, inThead: boolean) => {
      for (const child of node.children) {
        if (child.kind !== 'element') continue;
        if (child.tag === 'thead') {
          walkSection(child, true);
        } else if (child.tag === 'tbody' || child.tag === 'tfoot') {
          walkSection(child, false);
        } else if (child.tag === 'tr') {
          const cells: Array<{ el: SimpleAstElement; isHeader: boolean }> = [];
          for (const cell of child.children) {
            if (cell.kind === 'element' && (cell.tag === 'th' || cell.tag === 'td')) {
              cells.push({ el: cell, isHeader: inThead || cell.tag === 'th' });
            }
          }
          if (cells.length > 0) {
            rows.push({
              isHeader: inThead || cells.every((c) => c.isHeader),
              cells,
            });
          }
        }
      }
    };
    walkSection(tableEl, false);
    return rows;
  };

  const renderTable = (
    tableEl: SimpleAstElement,
    parentStyle: ComputedTextStyle,
    xLeft: number,
    availWidth: number,
  ) => {
    const rows = collectTableRows(tableEl);
    if (rows.length === 0) return;

    const colCount = rows.reduce((max, r) => Math.max(max, r.cells.length), 1);
    const colWidth = availWidth / colCount;
    const cellPadX = 6;
    const cellPadY = 5;

    cursorY -= 6;

    for (const row of rows) {
      const preparedCells = row.cells.map((cellObj) => {
        const cellStyle = resolveElementStyle(cellObj.el, {
          ...parentStyle,
          fontSize: Math.max(8.5, parentStyle.fontSize * 0.92),
          bold: cellObj.isHeader || parentStyle.bold,
        });
        const tokens: StyledToken[] = [];
        collectInlineTokens(cellObj.el.children, cellStyle, tokens);
        const wrapped = wrapInlineTokens(tokens, Math.max(24, colWidth - cellPadX * 2));
        return {
          isHeader: cellObj.isHeader,
          cellStyle,
          lines: wrapped,
        };
      });

      const lineH = Math.max(9.5, parentStyle.fontSize * 0.92) * 1.32;
      const maxLines = Math.max(1, ...preparedCells.map((c) => c.lines.length));
      const rowHeight = maxLines * lineH + cellPadY * 2;

      ensureVerticalSpace(rowHeight + 2);

      for (let c = 0; c < colCount; c++) {
        const cellX = xLeft + c * colWidth;
        const cellY = cursorY - rowHeight;
        const cellInfo = preparedCells[c];
        const bg =
          cellInfo?.cellStyle.bgColor ??
          (row.isHeader || cellInfo?.isHeader ? { r: 0.94, g: 0.96, b: 0.98 } : null);

        currentPage.drawRectangle({
          x: cellX,
          y: cellY,
          width: colWidth,
          height: rowHeight,
          color: bg ? rgb(bg.r, bg.g, bg.b) : undefined,
          borderColor: rgb(0.78, 0.82, 0.88),
          borderWidth: 0.75,
        });

        if (!cellInfo) continue;
        for (let li = 0; li < cellInfo.lines.length; li++) {
          const lineSegs = cellInfo.lines[li];
          const totalW = lineSegs.reduce((s, seg) => s + seg.width, 0);
          let dx = cellX + cellPadX;
          if (cellInfo.cellStyle.textAlign === 'center') {
            dx = cellX + Math.max(cellPadX, (colWidth - totalW) / 2);
          } else if (cellInfo.cellStyle.textAlign === 'right') {
            dx = cellX + Math.max(cellPadX, colWidth - cellPadX - totalW);
          }
          const baselineY =
            cursorY - cellPadY - (li + 1) * lineH + lineH * 0.24;
          for (const seg of lineSegs) {
            if (!seg.safeText) continue;
            currentPage.drawText(seg.safeText, {
              x: dx,
              y: baselineY,
              size: seg.style.fontSize,
              font: seg.font,
              color: rgb(seg.style.color.r, seg.style.color.g, seg.style.color.b),
            });
            dx += seg.width;
          }
        }
      }

      cursorY -= rowHeight;
    }

    cursorY -= 8;
  };

  const BLOCK_TAGS = new Set([
    'html',
    'body',
    'main',
    'section',
    'article',
    'header',
    'footer',
    'nav',
    'aside',
    'div',
    'p',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'blockquote',
    'pre',
    'hr',
    'table',
  ]);

  const hasNestedBlockChildren = (el: SimpleAstElement): boolean =>
    el.children.some((c) => c.kind === 'element' && BLOCK_TAGS.has(c.tag));

  const renderBlockNode = (
    node: SimpleAstNode,
    parentStyle: ComputedTextStyle,
    indentPt: number,
  ) => {
    const xLeft = marginPt + indentPt;
    const availWidth = Math.max(60, contentWidth - indentPt);

    if (node.kind === 'text') {
      if (!node.value.trim()) return;
      const tokens: StyledToken[] = [];
      collectInlineTokens([node], parentStyle, tokens);
      renderWrappedBlock(tokens, xLeft, availWidth, parentStyle, { spaceAfter: 4 });
      return;
    }

    const tag = node.tag;
    if (tag === 'head' || tag === 'style' || tag === 'script' || tag === 'meta' || tag === 'link' || tag === 'title') {
      return;
    }

    const elStyle = resolveElementStyle(node, parentStyle);

    if (tag === 'hr') {
      ensureVerticalSpace(16);
      cursorY -= 6;
      currentPage.drawLine({
        start: { x: xLeft, y: cursorY },
        end: { x: xLeft + availWidth, y: cursorY },
        thickness: 0.85,
        color: rgb(0.8, 0.84, 0.89),
      });
      cursorY -= 10;
      return;
    }

    if (tag === 'pre') {
      renderPreBlock(node, elStyle, xLeft, availWidth);
      return;
    }

    if (tag === 'table') {
      renderTable(node, elStyle, xLeft, availWidth);
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      cursorY -= 3;
      const parsedStart = Number(node.attrs.start ?? 1);
      let idx = Number.isFinite(parsedStart)
        ? Math.max(-99999, Math.min(999999, Math.trunc(parsedStart)))
        : 1;
      for (const child of node.children) {
        if (child.kind === 'element' && child.tag === 'li') {
          const liStyle = resolveElementStyle(child, elStyle);
          const prefix = tag === 'ol' ? `${idx}.` : '*';
          idx++;

          // Render inline portion of <li> + any nested lists cleanly
          const inlineChildren = child.children.filter(
            (c) => !(c.kind === 'element' && (c.tag === 'ul' || c.tag === 'ol')),
          );
          const tokens: StyledToken[] = [];
          collectInlineTokens(inlineChildren, liStyle, tokens);
          renderWrappedBlock(
            tokens,
            xLeft + 18,
            Math.max(50, availWidth - 18),
            liStyle,
            { spaceAfter: 3, bulletPrefix: prefix },
          );

          for (const nested of child.children) {
            if (nested.kind === 'element' && (nested.tag === 'ul' || nested.tag === 'ol')) {
              renderBlockNode(nested, liStyle, indentPt + 18);
            }
          }
        }
      }
      cursorY -= 4;
      return;
    }

    if (tag === 'blockquote') {
      const tokens: StyledToken[] = [];
      collectInlineTokens(node.children, elStyle, tokens);
      renderWrappedBlock(
        tokens,
        xLeft + 16,
        Math.max(50, availWidth - 16),
        { ...elStyle, color: { r: 0.28, g: 0.33, b: 0.41 } },
        { spaceBefore: 4, spaceAfter: 6, quoteBar: true },
      );
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const tokens: StyledToken[] = [];
      collectInlineTokens(node.children, elStyle, tokens);
      renderWrappedBlock(tokens, xLeft, availWidth, elStyle, {
        spaceBefore: tag === 'h1' ? 8 : 6,
        spaceAfter: 5,
      });
      return;
    }

    if (tag === 'p') {
      const tokens: StyledToken[] = [];
      collectInlineTokens(node.children, elStyle, tokens);
      renderWrappedBlock(tokens, xLeft, availWidth, elStyle, {
        spaceBefore: 2,
        spaceAfter: 6,
      });
      return;
    }

    // Generic container (html, body, div, section, article, etc.)
    if (hasNestedBlockChildren(node)) {
      let pendingInline: SimpleAstNode[] = [];
      const flushPendingInline = () => {
        if (pendingInline.length === 0) return;
        const hasVisible = pendingInline.some(
          (n) => n.kind === 'element' || n.value.trim().length > 0,
        );
        if (hasVisible) {
          const tokens: StyledToken[] = [];
          collectInlineTokens(pendingInline, elStyle, tokens);
          renderWrappedBlock(tokens, xLeft, availWidth, elStyle, { spaceAfter: 4 });
        }
        pendingInline = [];
      };

      for (const child of node.children) {
        if (child.kind === 'element' && BLOCK_TAGS.has(child.tag)) {
          flushPendingInline();
          renderBlockNode(child, elStyle, indentPt);
        } else {
          pendingInline.push(child);
        }
      }
      flushPendingInline();
    } else {
      const tokens: StyledToken[] = [];
      collectInlineTokens(node.children, elStyle, tokens);
      if (tokens.length > 0) {
        renderWrappedBlock(tokens, xLeft, availWidth, elStyle, { spaceAfter: 4 });
      }
    }
  };

  const rootStyle: ComputedTextStyle = {
    bold: false,
    italic: false,
    code: false,
    underline: false,
    fontSize: 11,
    color: { r: 0.09, g: 0.11, b: 0.16 },
    bgColor: null,
    textAlign: 'left',
  };

  renderBlockNode(ast, rootStyle, 0);

  return doc.save({ useObjectStreams: true });
}

// ============================================================================
// 3. Compare PDF Engine (Text LCS Diff + RGBA Pixel Diff + Comparison Report PDF)
// ============================================================================

export interface DiffRgbaResult {
  diffRgba: Uint8ClampedArray;
  width: number;
  height: number;
  changedPixels: number;
  totalPixels: number;
  changedPixelRatio: number;
}

export function diffRgbaBuffers(
  rgbaA: Uint8Array | Uint8ClampedArray,
  rgbaB: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options?: { threshold?: number },
): DiffRgbaResult {
  if (
    !rgbaA ||
    !rgbaB ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    throw new Error(`Invalid RGBA comparison dimensions: ${width}x${height}`);
  }
  const totalPixels = width * height;
  const expectedBytes = totalPixels * 4;
  if (rgbaA.length < expectedBytes || rgbaB.length < expectedBytes) {
    throw new Error(
      `RGBA buffer length mismatch for ${width}x${height}: got ${rgbaA.length} and ${rgbaB.length} bytes.`,
    );
  }

  const rawThreshold =
    typeof options?.threshold === 'number' && Number.isFinite(options.threshold)
      ? options.threshold
      : 24;
  const threshold = Math.max(1, rawThreshold);
  const diffRgba = new Uint8ClampedArray(expectedBytes);
  let changedPixels = 0;

  for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
    const dr = Math.abs(rgbaA[p] - rgbaB[p]);
    const dg = Math.abs(rgbaA[p + 1] - rgbaB[p + 1]);
    const db = Math.abs(rgbaA[p + 2] - rgbaB[p + 2]);
    const da = Math.abs(rgbaA[p + 3] - rgbaB[p + 3]);

    if (dr + dg + db + da > threshold) {
      changedPixels++;
      // Crisp rose/magenta #e11d48 highlight
      diffRgba[p] = 0xe1;
      diffRgba[p + 1] = 0x1d;
      diffRgba[p + 2] = 0x48;
      diffRgba[p + 3] = 255;
    } else {
      const lum = Math.round(0.2126 * rgbaA[p] + 0.7152 * rgbaA[p + 1] + 0.0722 * rgbaA[p + 2]);
      const dimmed = Math.round(lum * 0.35 + 255 * 0.65);
      diffRgba[p] = dimmed;
      diffRgba[p + 1] = dimmed;
      diffRgba[p + 2] = dimmed;
      diffRgba[p + 3] = 255;
    }
  }

  return {
    diffRgba,
    width,
    height,
    changedPixels,
    totalPixels,
    changedPixelRatio: totalPixels > 0 ? changedPixels / totalPixels : 0,
  };
}

export interface TextDiffEntry {
  type: 'unchanged' | 'added' | 'removed';
  value: string;
}

export interface PageComparisonResult {
  pageNumber: number; // 1-based
  existsInA: boolean;
  existsInB: boolean;
  widthA: number;
  heightA: number;
  widthB: number;
  heightB: number;
  dimensionsChanged: boolean;
  textA: string;
  textB: string;
  lineDiffs: TextDiffEntry[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  similarityPercent: number;
  hasChanges: boolean;
}

export interface PdfComparisonSummary {
  pageCountA: number;
  pageCountB: number;
  maxPages: number;
  changedPagesCount: number;
  unchangedPagesCount: number;
  totalAdded: number;
  totalRemoved: number;
  totalUnchanged: number;
  overallSimilarityPercent: number;
  identical: boolean;
  pages: PageComparisonResult[];
}

export interface ComparePdfOptions {
  ignoreWhitespace?: boolean;
  ignoreCase?: boolean;
}

interface ExtractedPdfPage {
  widthPt: number;
  heightPt: number;
  lines: string[];
  text: string;
}

async function extractDocumentPages(pdfBytes: Uint8Array): Promise<ExtractedPdfPage[]> {
  const pdfjs = getPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: pdfBytes.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  const pages: ExtractedPdfPage[] = [];

  try {
    pdfDoc = await loadingTask.promise;
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      const page = await pdfDoc.getPage(p);
      try {
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();

        const positioned: Array<{ x: number; y: number; str: string }> = [];
        for (const item of tc.items) {
          if (!('str' in item) || !item.str.trim()) continue;
          const m = pdfjsLib.Util.transform(vp.transform, item.transform);
          positioned.push({ x: m[4], y: m[5], str: item.str });
        }

        // Sort top-to-bottom in viewport space, then left-to-right
        positioned.sort((a, b) => (Math.abs(a.y - b.y) > 3.5 ? a.y - b.y : a.x - b.x));

        const lines: string[] = [];
        let currentLineY: number | null = null;
        let currentParts: string[] = [];

        for (const item of positioned) {
          if (currentLineY === null || Math.abs(item.y - currentLineY) <= 3.5) {
            currentParts.push(item.str.trim());
            if (currentLineY === null) currentLineY = item.y;
          } else {
            lines.push(currentParts.join(' '));
            currentParts = [item.str.trim()];
            currentLineY = item.y;
          }
        }
        if (currentParts.length > 0) {
          lines.push(currentParts.join(' '));
        }

        pages.push({
          widthPt: Number(vp.width.toFixed(2)),
          heightPt: Number(vp.height.toFixed(2)),
          lines,
          text: lines.join('\n'),
        });
      } finally {
        page.cleanup();
      }
    }
  } finally {
    if (pdfDoc) {
      await pdfDoc.destroy();
    } else {
      await loadingTask.destroy();
    }
  }

  return pages;
}

function computeLcsDiff(
  seqA: readonly string[],
  seqB: readonly string[],
  normalize: (s: string) => string,
): TextDiffEntry[] {
  const m = seqA.length;
  const n = seqB.length;
  if (m === 0 && n === 0) return [];
  if (m === 0) return seqB.map((value) => ({ type: 'added', value }));
  if (n === 0) return seqA.map((value) => ({ type: 'removed', value }));

  const normA = seqA.map(normalize);
  const normB = seqB.map(normalize);

  // Guard huge sequences so memory stays bounded
  if (m * n > 2_500_000) {
    const setA = new Set(normA);
    const setB = new Set(normB);
    const out: TextDiffEntry[] = [];
    for (let i = 0; i < m; i++) {
      out.push({ type: setB.has(normA[i]) ? 'unchanged' : 'removed', value: seqA[i] });
    }
    for (let j = 0; j < n; j++) {
      if (!setA.has(normB[j])) {
        out.push({ type: 'added', value: seqB[j] });
      }
    }
    return out;
  }

  const dp = new Uint32Array((m + 1) * (n + 1));
  const rowStride = n + 1;

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (normA[i] === normB[j]) {
        dp[i * rowStride + j] = dp[(i + 1) * rowStride + (j + 1)] + 1;
      } else {
        const down = dp[(i + 1) * rowStride + j];
        const right = dp[i * rowStride + (j + 1)];
        dp[i * rowStride + j] = down >= right ? down : right;
      }
    }
  }

  const diffs: TextDiffEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (normA[i] === normB[j]) {
      diffs.push({ type: 'unchanged', value: seqB[j] });
      i++;
      j++;
    } else if (dp[(i + 1) * rowStride + j] >= dp[i * rowStride + (j + 1)]) {
      diffs.push({ type: 'removed', value: seqA[i] });
      i++;
    } else {
      diffs.push({ type: 'added', value: seqB[j] });
      j++;
    }
  }
  while (i < m) {
    diffs.push({ type: 'removed', value: seqA[i++] });
  }
  while (j < n) {
    diffs.push({ type: 'added', value: seqB[j++] });
  }

  return diffs;
}

export async function comparePdfDocuments(
  pdfBytesA: Uint8Array,
  pdfBytesB: Uint8Array,
  options?: ComparePdfOptions,
): Promise<PdfComparisonSummary> {
  if (!pdfBytesA?.byteLength || !pdfBytesB?.byteLength) {
    throw new Error('Both PDF documents must be non-empty buffers to compare.');
  }

  const [pagesA, pagesB] = await Promise.all([
    extractDocumentPages(pdfBytesA),
    extractDocumentPages(pdfBytesB),
  ]);
  if (pagesA.length === 0 || pagesB.length === 0) {
    throw new Error('Cannot compare PDF documents containing 0 pages.');
  }

  const normalize = (line: string): string => {
    let s = line;
    if (options?.ignoreWhitespace !== false) {
      s = s.trim().replace(/\s+/g, ' ');
    }
    if (options?.ignoreCase) {
      s = s.toLowerCase();
    }
    return s;
  };

  const maxPages = Math.max(pagesA.length, pagesB.length);
  const pageResults: PageComparisonResult[] = [];

  let changedPagesCount = 0;
  let totalAdded = 0;
  let totalRemoved = 0;
  let totalUnchanged = 0;

  for (let idx = 0; idx < maxPages; idx++) {
    const pA = pagesA[idx];
    const pB = pagesB[idx];
    const existsInA = Boolean(pA);
    const existsInB = Boolean(pB);

    const widthA = pA?.widthPt ?? 0;
    const heightA = pA?.heightPt ?? 0;
    const widthB = pB?.widthPt ?? 0;
    const heightB = pB?.heightPt ?? 0;
    const dimensionsChanged =
      !existsInA ||
      !existsInB ||
      Math.abs(widthA - widthB) > 0.5 ||
      Math.abs(heightA - heightB) > 0.5;

    const linesA = pA?.lines ?? [];
    const linesB = pB?.lines ?? [];
    const lineDiffs = computeLcsDiff(linesA, linesB, normalize);

    let addedCount = 0;
    let removedCount = 0;
    let unchangedCount = 0;
    for (const d of lineDiffs) {
      if (d.type === 'added') addedCount++;
      else if (d.type === 'removed') removedCount++;
      else unchangedCount++;
    }

    const denom = 2 * unchangedCount + addedCount + removedCount;
    const similarityPercent =
      denom === 0
        ? existsInA && existsInB && !dimensionsChanged
          ? 100
          : existsInA && existsInB
            ? 95
            : 0
        : Number(((2 * unchangedCount * 100) / denom).toFixed(2));

    const hasChanges =
      !existsInA || !existsInB || dimensionsChanged || addedCount > 0 || removedCount > 0;

    if (hasChanges) changedPagesCount++;
    totalAdded += addedCount;
    totalRemoved += removedCount;
    totalUnchanged += unchangedCount;

    pageResults.push({
      pageNumber: idx + 1,
      existsInA,
      existsInB,
      widthA,
      heightA,
      widthB,
      heightB,
      dimensionsChanged,
      textA: pA?.text ?? '',
      textB: pB?.text ?? '',
      lineDiffs,
      addedCount,
      removedCount,
      unchangedCount,
      similarityPercent,
      hasChanges,
    });
  }

  const totalDenom = 2 * totalUnchanged + totalAdded + totalRemoved;
  const overallSimilarityPercent =
    totalDenom > 0
      ? Number(((2 * totalUnchanged * 100) / totalDenom).toFixed(2))
      : changedPagesCount === 0
        ? 100
        : Number((((maxPages - changedPagesCount) / Math.max(1, maxPages)) * 100).toFixed(2));

  return {
    pageCountA: pagesA.length,
    pageCountB: pagesB.length,
    maxPages,
    changedPagesCount,
    unchangedPagesCount: maxPages - changedPagesCount,
    totalAdded,
    totalRemoved,
    totalUnchanged,
    overallSimilarityPercent,
    identical: changedPagesCount === 0,
    pages: pageResults,
  };
}

export interface ComparisonReportOptions {
  title?: string;
  labelA?: string;
  labelB?: string;
}

export async function buildComparisonReportPdf(
  comparison: PdfComparisonSummary,
  options?: ComparisonReportOptions,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;

  const titleText = toWinAnsiSafe(
    options?.title ?? 'OpenPDF Comparison Report',
    fontBold,
  );
  const labelA = toWinAnsiSafe(options?.labelA ?? 'Document A (Baseline)', fontRegular);
  const labelB = toWinAnsiSafe(options?.labelB ?? 'Document B (Revised)', fontRegular);

  doc.setTitle(titleText);
  doc.setProducer('OpenPDF');
  doc.setCreator('OpenPDF');

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  const drawWrappedLine = (
    raw: string,
    font: PDFFont,
    size: number,
    color: [number, number, number],
    bg?: [number, number, number],
  ) => {
    const safe = toWinAnsiSafe(raw, font);
    const lineH = size * 1.42;
    const maxW = contentWidth - 12;

    const words = safe.split(/( +)/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    const pushOversizedWord = (word: string) => {
      let chunk = '';
      let chunkW = 0;
      for (const ch of word) {
        const chW = font.widthOfTextAtSize(ch, size);
        if (chunk.length > 0 && chunkW + chW > maxW) {
          lines.push(chunk);
          chunk = ch;
          chunkW = chW;
        } else {
          chunk += ch;
          chunkW += chW;
        }
      }
      cur = chunk;
    };
    for (const w of words) {
      const candidate = cur + w;
      if (cur && font.widthOfTextAtSize(candidate, size) > maxW) {
        lines.push(cur.trimEnd());
        const nextWord = w.trimStart();
        if (font.widthOfTextAtSize(nextWord, size) > maxW) {
          pushOversizedWord(nextWord);
        } else {
          cur = nextWord;
        }
      } else if (!cur && font.widthOfTextAtSize(w, size) > maxW) {
        pushOversizedWord(w);
      } else {
        cur = candidate;
      }
    }
    if (cur || lines.length === 0) lines.push(cur);

    for (const ln of lines) {
      ensureSpace(lineH + 2);
      if (bg) {
        page.drawRectangle({
          x: margin,
          y: y - lineH + 2,
          width: contentWidth,
          height: lineH,
          color: rgb(bg[0], bg[1], bg[2]),
        });
      }
      if (ln) {
        page.drawText(ln, {
          x: margin + 6,
          y: y - size,
          size,
          font,
          color: rgb(color[0], color[1], color[2]),
        });
      }
      y -= lineH;
    }
  };

  // Header Banner
  page.drawText(titleText, {
    x: margin,
    y: y - 20,
    size: 20,
    font: fontBold,
    color: rgb(0.09, 0.11, 0.16),
  });
  y -= 30;

  drawWrappedLine(`${labelA} (${comparison.pageCountA} pages) vs ${labelB} (${comparison.pageCountB} pages)`, fontRegular, 10.5, [0.32, 0.38, 0.46]);
  y -= 6;

  // Executive Summary Card
  const summaryH = 58;
  ensureSpace(summaryH + 10);
  page.drawRectangle({
    x: margin,
    y: y - summaryH,
    width: contentWidth,
    height: summaryH,
    color: rgb(0.96, 0.97, 0.99),
    borderColor: rgb(0.82, 0.86, 0.91),
    borderWidth: 1,
  });

  const verdict = comparison.identical ? 'IDENTICAL DOCUMENTS' : 'DIFFERENCES DETECTED';
  page.drawText(
    toWinAnsiSafe(
      `Status: ${verdict}  |  Overall Similarity: ${comparison.overallSimilarityPercent}%`,
      fontBold,
    ),
    {
      x: margin + 12,
      y: y - 22,
      size: 11,
      font: fontBold,
      color: comparison.identical ? rgb(0.08, 0.5, 0.24) : rgb(0.75, 0.12, 0.24),
    },
  );
  page.drawText(
    toWinAnsiSafe(
      `Changed Pages: ${comparison.changedPagesCount} / ${comparison.maxPages}   |   Added Lines: +${comparison.totalAdded}   |   Removed Lines: -${comparison.totalRemoved}`,
      fontRegular,
    ),
    {
      x: margin + 12,
      y: y - 42,
      size: 10,
      font: fontRegular,
      color: rgb(0.2, 0.25, 0.33),
    },
  );
  y -= summaryH + 16;

  // Per-Page Breakdown
  for (const pg of comparison.pages) {
    ensureSpace(36);
    const statusLabel = !pg.existsInA
      ? 'ADDED IN B'
      : !pg.existsInB
        ? 'REMOVED IN B'
        : pg.hasChanges
          ? 'MODIFIED'
          : 'IDENTICAL';

    drawWrappedLine(
      `Page ${pg.pageNumber} — ${statusLabel} (Similarity: ${pg.similarityPercent}%, +${pg.addedCount} / -${pg.removedCount})`,
      fontBold,
      11.5,
      [0.12, 0.16, 0.24],
      [0.93, 0.95, 0.98],
    );

    if (pg.dimensionsChanged && pg.existsInA && pg.existsInB) {
      drawWrappedLine(
        `Dimensions changed: ${pg.widthA}x${pg.heightA}pt -> ${pg.widthB}x${pg.heightB}pt`,
        fontRegular,
        9.5,
        [0.55, 0.32, 0.05],
      );
    }

    for (const diff of pg.lineDiffs) {
      if (diff.type === 'added') {
        drawWrappedLine(`+ ${diff.value}`, fontMono, 9, [0.08, 0.45, 0.2], [0.92, 0.99, 0.94]);
      } else if (diff.type === 'removed') {
        drawWrappedLine(`- ${diff.value}`, fontMono, 9, [0.72, 0.1, 0.22], [1.0, 0.93, 0.95]);
      }
    }

    y -= 8;
  }

  return doc.save({ useObjectStreams: true });
}
