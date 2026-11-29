import type { SourceDocument, WorkspacePage } from '../types/studio';

/**
 * Maximum Undo/Redo stack depth (>= 25 target in MOBILE_UX.md).
 * Safe on Mobile Safari because snapshots share immutable `thumbnailUrl` (`blob:`/`data:`)
 * and `SourceDocument.bytes` (`Uint8Array`) references structurally rather than cloning pixel buffers.
 */
export const MAX_HISTORY_STEPS = 40;

export interface WorkspaceSnapshot {
  label: string;
  pages: WorkspacePage[];
  documents: SourceDocument[];
}

export interface HistoryState {
  past: WorkspaceSnapshot[];
  present: WorkspaceSnapshot;
  future: WorkspaceSnapshot[];
}

export function createInitialHistoryState(): HistoryState {
  return {
    past: [],
    present: {
      label: 'Initial workspace',
      pages: [],
      documents: [],
    },
    future: [],
  };
}

function collectReferencedBlobUrls(state: HistoryState): Set<string> {
  const urls = new Set<string>();
  const addFromSnapshot = (snap: WorkspaceSnapshot) => {
    for (const page of snap.pages) {
      if (page.thumbnailUrl && page.thumbnailUrl.startsWith('blob:')) {
        urls.add(page.thumbnailUrl);
      }
    }
  };
  addFromSnapshot(state.present);
  for (const s of state.past) addFromSnapshot(s);
  for (const s of state.future) addFromSnapshot(s);
  return urls;
}

function pruneUnreferencedDocuments(
  pages: WorkspacePage[],
  documents: SourceDocument[]
): SourceDocument[] {
  const activeDocIds = new Set(pages.map((p) => p.docId));
  return documents.filter((d) => activeDocIds.has(d.id));
}

export interface HistoryTransitionResult {
  nextState: HistoryState;
  evictedBlobUrls: string[];
}

export function pushWorkspaceSnapshot(
  current: HistoryState,
  nextSnapshot: WorkspaceSnapshot,
  maxSteps = MAX_HISTORY_STEPS
): HistoryTransitionResult {
  const beforeUrls = collectReferencedBlobUrls(current);
  const prunedSnapshot: WorkspaceSnapshot = {
    label: nextSnapshot.label,
    pages: nextSnapshot.pages,
    documents: pruneUnreferencedDocuments(nextSnapshot.pages, nextSnapshot.documents),
  };

  const nextPast = [...current.past, current.present];
  const trimmedPast =
    nextPast.length > maxSteps ? nextPast.slice(nextPast.length - maxSteps) : nextPast;

  const nextState: HistoryState = {
    past: trimmedPast,
    present: prunedSnapshot,
    future: [],
  };

  const afterUrls = collectReferencedBlobUrls(nextState);
  const evictedBlobUrls: string[] = [];
  for (const url of beforeUrls) {
    if (!afterUrls.has(url)) {
      evictedBlobUrls.push(url);
    }
  }

  return { nextState, evictedBlobUrls };
}

export function undoWorkspaceHistory(current: HistoryState): HistoryState {
  if (current.past.length === 0) {
    return current;
  }
  const previous = current.past[current.past.length - 1];
  const nextPast = current.past.slice(0, -1);
  return {
    past: nextPast,
    present: previous,
    future: [current.present, ...current.future],
  };
}

export function redoWorkspaceHistory(current: HistoryState): HistoryState {
  if (current.future.length === 0) {
    return current;
  }
  const [next, ...remainingFuture] = current.future;
  return {
    past: [...current.past, current.present],
    present: next,
    future: remainingFuture,
  };
}

/**
 * Prunes transient UI references (`selectedIds` and `previewPageId`) whenever Undo/Redo
 * or workspace updates change the active page set, preventing stale selection counts
 * or orphaned lightbox modals.
 */
export function reconcileWorkspaceUiState(
  restoredPages: readonly WorkspacePage[],
  selectedIds: ReadonlySet<string>,
  previewPageId: string | null
): { selectedIds: Set<string>; previewPageId: string | null } {
  const validIds = new Set(restoredPages.map((p) => p.id));
  const nextSelected = new Set<string>();
  for (const id of selectedIds) {
    if (validIds.has(id)) {
      nextSelected.add(id);
    }
  }
  const nextPreviewId =
    previewPageId !== null && validIds.has(previewPageId) ? previewPageId : null;
  return {
    selectedIds: nextSelected,
    previewPageId: nextPreviewId,
  };
}

export function revokeBlobUrls(urls: Iterable<string>): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') {
    return;
  }
  for (const url of urls) {
    if (url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // ignore already-revoked URLs
      }
    }
  }
}

export function collectAllHistoryBlobUrls(state: HistoryState): string[] {
  return [...collectReferencedBlobUrls(state)];
}
