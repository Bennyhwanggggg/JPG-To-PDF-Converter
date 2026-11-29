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

export function normalizeBasePath(basePath: string = RUNTIME_DEFAULT_BASE_PATH): string {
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

export function buildBaseAssetPath(
  assetPath: string,
  basePath: string = RUNTIME_DEFAULT_BASE_PATH,
): string {
  const base = normalizeBasePath(basePath);
  const raw = (assetPath || '').trim();
  if (!raw || raw === '/' || raw === '.' || raw === './') {
    return base;
  }
  if (base !== '/' && raw.startsWith(base)) {
    return raw;
  }
  const clean = raw.replace(/^(?:\.\/|\/)+/, '');
  return `${base}${clean}`;
}

export function buildToolPath(
  slug?: OpenPdfToolSlug | null,
  basePath: string = RUNTIME_DEFAULT_BASE_PATH,
  search: string = '',
): string {
  const base = normalizeBasePath(basePath);
  const normalizedSearch = search
    ? search.startsWith('?')
      ? search
      : `?${search}`
    : '';

  if (!slug) {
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
