export interface SelectionRangeResult {
  indices: number[];
  error: string | null;
}

export interface SplitRangeGroup {
  label: string;
  indices: number[];
}

export interface SplitRangeGroupsResult {
  groups: SplitRangeGroup[];
  error: string | null;
}

/**
 * Parses a human-friendly 1-based page range string such as "1-3, 5, 8-10"
 * into deduplicated, sorted 0-based page indices.
 */
export function parseSelectionRange(input: string, totalPages: number): SelectionRangeResult {
  const trimmed = input.trim();
  if (totalPages <= 0) {
    return { indices: [], error: trimmed ? 'No pages available to select.' : null };
  }
  if (!trimmed) {
    return { indices: [], error: null };
  }

  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { indices: [], error: null };
  }

  const seen = new Set<number>();

  for (const part of parts) {
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    const singleMatch = /^(\d+)$/.exec(part);

    if (singleMatch) {
      const pageNum = Number.parseInt(singleMatch[1], 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          indices: [],
          error: `Page ${pageNum} is out of bounds (valid range: 1-${totalPages}).`,
        };
      }
      seen.add(pageNum - 1);
    } else if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          indices: [],
          error: `Range "${part}" is out of bounds (valid range: 1-${totalPages}).`,
        };
      }
      if (start > end) {
        return {
          indices: [],
          error: `Range "${part}" must have start <= end.`,
        };
      }
      for (let p = start; p <= end; p++) {
        seen.add(p - 1);
      }
    } else {
      return {
        indices: [],
        error: `Invalid range token "${part}". Example: 1-3, 5`,
      };
    }
  }

  return {
    indices: Array.from(seen).sort((a, b) => a - b),
    error: null,
  };
}

/**
 * Parses comma-separated custom split ranges (e.g. "1-2, 3-5, 6") into separate output PDF groups.
 */
export function parseSplitRangeGroups(input: string, totalPages: number): SplitRangeGroupsResult {
  const trimmed = input.trim();
  if (totalPages <= 0) {
    return { groups: [], error: 'Load at least one page before splitting.' };
  }
  if (!trimmed) {
    return { groups: [], error: 'Enter at least one page range (e.g. 1-2, 3-5).' };
  }

  const parts = trimmed.split(',').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) {
    return { groups: [], error: 'Enter at least one page range (e.g. 1-2, 3-5).' };
  }

  const groups: SplitRangeGroup[] = [];

  for (const part of parts) {
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    const singleMatch = /^(\d+)$/.exec(part);

    if (singleMatch) {
      const pageNum = Number.parseInt(singleMatch[1], 10);
      if (pageNum < 1 || pageNum > totalPages) {
        return {
          groups: [],
          error: `Page ${pageNum} is out of bounds (1-${totalPages}).`,
        };
      }
      groups.push({
        label: `p${pageNum}`,
        indices: [pageNum - 1],
      });
    } else if (rangeMatch) {
      const start = Number.parseInt(rangeMatch[1], 10);
      const end = Number.parseInt(rangeMatch[2], 10);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        return {
          groups: [],
          error: `Range "${part}" is out of bounds (1-${totalPages}).`,
        };
      }
      if (start > end) {
        return {
          groups: [],
          error: `Range "${part}" must have start <= end.`,
        };
      }
      const indices: number[] = [];
      for (let p = start; p <= end; p++) {
        indices.push(p - 1);
      }
      groups.push({
        label: start === end ? `p${start}` : `p${start}-${end}`,
        indices,
      });
    } else {
      return {
        groups: [],
        error: `Invalid range token "${part}". Use syntax like 1-2, 3-5.`,
      };
    }
  }

  return { groups, error: null };
}

/**
 * Splits totalPages into fixed chunks of size `everyN`.
 */
export function buildEveryNGroups(totalPages: number, everyN: number): SplitRangeGroup[] {
  if (totalPages <= 0) return [];
  const step = Math.max(1, Math.floor(everyN));
  const groups: SplitRangeGroup[] = [];
  for (let i = 0; i < totalPages; i += step) {
    const end = Math.min(totalPages, i + step);
    const indices: number[] = [];
    for (let p = i; p < end; p++) {
      indices.push(p);
    }
    const startOneBased = i + 1;
    const endOneBased = end;
    groups.push({
      label: startOneBased === endOneBased ? `p${startOneBased}` : `p${startOneBased}-${endOneBased}`,
      indices,
    });
  }
  return groups;
}

/**
 * Bursts each page into its own 1-page group.
 */
export function buildBurstGroups(totalPages: number): SplitRangeGroup[] {
  const padWidth = Math.max(2, String(totalPages).length);
  const groups: SplitRangeGroup[] = [];
  for (let i = 0; i < totalPages; i++) {
    groups.push({
      label: `page-${String(i + 1).padStart(padWidth, '0')}`,
      indices: [i],
    });
  }
  return groups;
}

/**
 * Formats 0-based indices into compact 1-based range string (e.g. [0,1,2,4] -> "1-3, 5").
 */
export function formatIndicesAsRange(indices: number[]): string {
  if (indices.length === 0) return '';
  const sorted = Array.from(new Set(indices))
    .filter((n) => n >= 0 && Number.isInteger(n))
    .sort((a, b) => a - b);
  if (sorted.length === 0) return '';

  const ranges: string[] = [];
  let rangeStart = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      ranges.push(rangeStart === prev ? `${rangeStart + 1}` : `${rangeStart + 1}-${prev + 1}`);
      rangeStart = curr;
      prev = curr;
    }
  }
  ranges.push(rangeStart === prev ? `${rangeStart + 1}` : `${rangeStart + 1}-${prev + 1}`);
  return ranges.join(', ');
}
