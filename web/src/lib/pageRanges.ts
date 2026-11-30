const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

export function sortFilesNaturally<T extends { name: string }>(files: readonly T[]): T[] {
  return [...files].sort((a, b) => naturalCompare(a.name, b.name));
}

export interface ParsedPageRanges {
  /** Ordered 0-based page indices matching the user's range expression. */
  indices: number[];
  /** Individual 0-based segments (for split-by-range mode). */
  segments: { label: string; indices: number[] }[];
}

export interface PageRangeValidationResult {
  valid: boolean;
  error?: string;
  parsed?: ParsedPageRanges;
}

/**
 * Parses human-friendly 1-based inclusive range expressions like:
 *   "1-3, 5, 8-10"
 * Empty/whitespace expression resolves to all pages [0 .. totalPages - 1].
 */
export function parsePageRangeExpression(
  expression: string,
  totalPages: number,
  options?: { deduplicate?: boolean; allowEmptyAsAll?: boolean }
): PageRangeValidationResult {
  const deduplicate = options?.deduplicate ?? false;
  const allowEmptyAsAll = options?.allowEmptyAsAll ?? true;
  const safeExpr = typeof expression === 'string' ? expression : String(expression ?? '');
  const trimmed = safeExpr.trim();

  if (!Number.isFinite(totalPages) || Math.floor(totalPages) <= 0) {
    return { valid: false, error: 'Workspace has no pages yet.' };
  }
  const safeTotal = Math.floor(totalPages);

  if (!trimmed) {
    if (!allowEmptyAsAll) {
      return { valid: false, error: 'Enter at least one page or range (e.g. 1-3, 5).' };
    }
    const all = Array.from({ length: safeTotal }, (_, idx) => idx);
    return {
      valid: true,
      parsed: {
        indices: all,
        segments: [{ label: `1-${safeTotal}`, indices: all }],
      },
    };
  }

  const rawTokens = trimmed.split(',');
  const allIndices: number[] = [];
  const seen = new Set<number>();
  const segments: { label: string; indices: number[] }[] = [];

  for (const rawToken of rawTokens) {
    const token = rawToken.trim();
    if (!token) {
      return {
        valid: false,
        error: 'Empty range segment detected. Use comma-separated values like "1-3, 5".',
      };
    }

    const singleMatch = /^(\d+)$/.exec(token);
    if (singleMatch) {
      const pageNum = Number(singleMatch[1]);
      if (!Number.isSafeInteger(pageNum) || pageNum < 1) {
        return {
          valid: false,
          error: `Page numbers start at 1 (got "${token}").`,
        };
      }
      if (pageNum > safeTotal) {
        return {
          valid: false,
          error: `Page ${pageNum} exceeds workspace page count (${safeTotal}).`,
        };
      }
      const zeroIdx = pageNum - 1;
      segments.push({ label: `${pageNum}`, indices: [zeroIdx] });
      if (!deduplicate || !seen.has(zeroIdx)) {
        seen.add(zeroIdx);
        allIndices.push(zeroIdx);
      }
      continue;
    }

    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < 1) {
        return {
          valid: false,
          error: `Page numbers start at 1 (got "${token}").`,
        };
      }
      if (start > end) {
        return {
          valid: false,
          error: `Invalid descending range "${token}" — start page must be <= end page.`,
        };
      }
      if (end > safeTotal) {
        return {
          valid: false,
          error: `Range "${token}" exceeds workspace page count (${safeTotal}).`,
        };
      }
      const segIndices: number[] = [];
      for (let p = start; p <= end; p++) {
        const zeroIdx = p - 1;
        segIndices.push(zeroIdx);
        if (!deduplicate || !seen.has(zeroIdx)) {
          seen.add(zeroIdx);
          allIndices.push(zeroIdx);
        }
      }
      segments.push({
        label: start === end ? `${start}` : `${start}-${end}`,
        indices: segIndices,
      });
      continue;
    }

    return {
      valid: false,
      error: `Malformed range token "${token}". Expected numbers or ranges like "1-3, 5".`,
    };
  }

  return {
    valid: true,
    parsed: {
      indices: allIndices,
      segments,
    },
  };
}

export function chunkPageIndices(
  totalPages: number,
  chunkSize: number
): { label: string; indices: number[] }[] {
  if (!Number.isFinite(totalPages) || Math.floor(totalPages) <= 0) {
    return [];
  }
  const safeTotal = Math.floor(totalPages);
  const safeSize =
    Number.isFinite(chunkSize) && Math.floor(chunkSize) >= 1 ? Math.floor(chunkSize) : 1;
  const chunks: { label: string; indices: number[] }[] = [];
  for (let start = 0; start < safeTotal; start += safeSize) {
    const end = Math.min(safeTotal, start + safeSize);
    const indices: number[] = [];
    for (let i = start; i < end; i++) {
      indices.push(i);
    }
    chunks.push({
      label: start + 1 === end ? `${start + 1}` : `${start + 1}-${end}`,
      indices,
    });
  }
  return chunks;
}

export function sanitizeOutputStem(raw: string, fallback = 'studio-export'): string {
  const safeRaw = typeof raw === 'string' ? raw : '';
  const withoutExt = safeRaw.trim().replace(/\.(pdf|zip|png|jpe?g|webp)$/i, '');
  const cleaned = withoutExt
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, 180)
    .replace(/[.-]+$/g, '');
  return cleaned || fallback;
}
