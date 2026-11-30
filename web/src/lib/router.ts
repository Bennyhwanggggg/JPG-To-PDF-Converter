import { getToolMeta, type OpenPdfToolSlug } from './openpdfCatalog';

export const RUNTIME_DEFAULT_BASE_PATH = '/';
export const GITHUB_PAGES_BASE_PATH = '/JPG-To-PDF-Converter/';

export function getRuntimeBasePath(): string {
  const envBase =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.BASE_URL
      : undefined;
  return normalizeBasePath(envBase || RUNTIME_DEFAULT_BASE_PATH);
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function stripOriginIfFullUrl(input: string): string {
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:\/\//.test(input)) {
    try {
      const parsed = new URL(input);
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return input.replace(/^[a-zA-Z][a-zA-Z\d+.-]*:\/\/[^/]*/, '') || '/';
    }
  }
  return input;
}

export function normalizeBasePath(basePath: string = RUNTIME_DEFAULT_BASE_PATH): string {
  const safeInput = typeof basePath === 'string' ? basePath : RUNTIME_DEFAULT_BASE_PATH;
  const trimmed = stripOriginIfFullUrl(safeInput.trim())
    .replace(/\\/g, '/')
    .split(/[?#]/, 1)[0]
    .replace(/[\u0000-\u001F\u007F]+/g, '')
    .trim();
  if (!trimmed || trimmed === '.' || trimmed === './') {
    return '/';
  }
  let normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (!normalized.endsWith('/')) {
    normalized = `${normalized}/`;
  }
  return normalized.replace(/\/{2,}/g, '/');
}

export function buildBaseAssetPath(
  assetPath: string,
  basePath: string = RUNTIME_DEFAULT_BASE_PATH,
): string {
  const base = normalizeBasePath(basePath);
  const raw = (typeof assetPath === 'string' ? assetPath : '')
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001F\u007F]+/g, '')
    .trim();
  if (!raw || raw === '/' || raw === '.' || raw === './') {
    return base;
  }
  if (/^(?:javascript|data|vbscript):/i.test(raw)) {
    return base;
  }
  if (base !== '/' && raw.startsWith(base)) {
    return raw.replace(/\/{2,}/g, '/');
  }
  const clean = raw.replace(/^(?:\.\/|\/)+/, '').replace(/\/{2,}/g, '/');
  return `${base}${clean}`;
}

export function buildToolPath(
  slug?: OpenPdfToolSlug | null,
  basePath: string = RUNTIME_DEFAULT_BASE_PATH,
  search: string = '',
): string {
  const base = normalizeBasePath(basePath);
  const rawSearch = typeof search === 'string' ? search.trim() : '';
  const queryBody = rawSearch.replace(/^\?+/, '').trim();
  const normalizedSearch = queryBody ? `?${queryBody}` : '';

  if (!slug || typeof slug !== 'string') {
    return `${base}${normalizedSearch}`;
  }
  const meta = getToolMeta(slug);
  if (!meta) {
    return `${base}${normalizedSearch}`;
  }
  return `${base}${meta.slug}/${normalizedSearch}`;
}

export function resolveToolSlugFromUrl(
  pathname: string,
  search: string = '',
  basePath: string = RUNTIME_DEFAULT_BASE_PATH,
): OpenPdfToolSlug | null {
  const safePathInput = typeof pathname === 'string' ? stripOriginIfFullUrl(pathname.trim()) : '/';
  const withoutHash = safePathInput.split('#', 1)[0];
  const qIndex = withoutHash.indexOf('?');
  const pathOnly = qIndex >= 0 ? withoutHash.slice(0, qIndex) : withoutHash;
  const inlineSearch = qIndex >= 0 ? withoutHash.slice(qIndex + 1) : '';
  const effectiveSearch = typeof search === 'string' && search.trim() ? search.trim() : inlineSearch;

  if (effectiveSearch) {
    const rawQuery = effectiveSearch.startsWith('?') ? effectiveSearch.slice(1) : effectiveSearch;
    const params = new URLSearchParams(rawQuery);
    const queryTool = params.get('tool');
    if (queryTool) {
      const fromQuery = getToolMeta(safeDecodeSegment(queryTool));
      if (fromQuery) {
        return fromQuery.slug;
      }
    }
  }

  const base = normalizeBasePath(basePath);
  let relativePath = (pathOnly || '/')
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .trim();
  relativePath = relativePath.replace(/\/index\.(?:html|md)$/i, '/');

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
    .map((s) => safeDecodeSegment(s).trim().replace(/\.(?:html|md)$/i, ''))
    .filter(Boolean);

  for (const segment of segments) {
    const matched = getToolMeta(segment);
    if (matched) {
      return matched.slug;
    }
  }

  return null;
}
