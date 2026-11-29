export interface GridItemRect {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Pure helper that resolves the target insertion index in a 1D or 2D responsive card grid
 * from layout bounding boxes (`getBoundingClientRect()`) and pointer coordinates (`clientX`, `clientY`).
 *
 * Works cleanly on Mobile Safari 2-column portrait grids, 3/4-column desktop grids, and single-column lists.
 */
export function computeGridReorderIndex(
  rects: readonly GridItemRect[],
  clientX: number,
  clientY: number,
  sourceIndex: number
): number {
  if (rects.length <= 1) {
    return 0;
  }

  // 1. Direct hit inside a card box
  for (const rect of rects) {
    const right = rect.left + rect.width;
    const bottom = rect.top + rect.height;
    if (clientX >= rect.left && clientX <= right && clientY >= rect.top && clientY <= bottom) {
      return rect.index;
    }
  }

  // 2. Group items into visual rows (items whose vertical centers are within half a card height)
  const sorted = [...rects].sort((a, b) =>
    Math.abs(a.top - b.top) > Math.min(a.height, b.height) * 0.45
      ? a.top - b.top
      : a.left - b.left
  );

  // Above the very first row
  const first = sorted[0];
  if (clientY < first.top) {
    return first.index;
  }

  // Below the very last row
  const last = sorted[sorted.length - 1];
  if (clientY > last.top + last.height) {
    return last.index;
  }

  // Otherwise pick the card whose center is closest in Euclidean distance (weighted slightly to Y row)
  let closestIndex = sourceIndex;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const rect of sorted) {
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = (clientY - cy) * 1.35;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      closestIndex = rect.index;
    }
  }

  return Math.max(0, Math.min(rects.length - 1, closestIndex));
}

export function reorderArray<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Computes per-frame vertical auto-scroll delta (px) when dragging near top or bottom viewport edges.
 */
export function computeAutoScrollDelta(params: {
  clientY: number;
  topBoundary: number;
  bottomBoundary: number;
  edgeThresholdPx?: number;
  maxSpeedPxPerFrame?: number;
}): number {
  const {
    clientY,
    topBoundary,
    bottomBoundary,
    edgeThresholdPx = 76,
    maxSpeedPxPerFrame = 16,
  } = params;

  const usableSpan = bottomBoundary - topBoundary;
  if (usableSpan <= 80) return 0;

  const zone = Math.min(edgeThresholdPx, usableSpan / 3);
  if (clientY < topBoundary + zone) {
    const intensity = Math.min(1.5, (topBoundary + zone - clientY) / zone);
    return -Math.round(intensity * maxSpeedPxPerFrame);
  }
  if (clientY > bottomBoundary - zone) {
    const intensity = Math.min(1.5, (clientY - (bottomBoundary - zone)) / zone);
    return Math.round(intensity * maxSpeedPxPerFrame);
  }
  return 0;
}

export function formatReorderAnnouncement(
  sourceName: string,
  fromIndex: number,
  toIndex: number,
  total: number
): string {
  return `Moved ${sourceName} from page ${fromIndex + 1} to page ${toIndex + 1} of ${total}.`;
}
