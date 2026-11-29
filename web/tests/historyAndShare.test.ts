import { describe, expect, it, vi } from 'vitest';
import {
  canShareExportedFile,
  formatBytes,
  shareExportedFile,
} from '../src/lib/fileShare';
import {
  MAX_HISTORY_STEPS,
  createInitialHistoryState,
  pushWorkspaceSnapshot,
  reconcileWorkspaceUiState,
  redoWorkspaceHistory,
  undoWorkspaceHistory,
} from '../src/lib/history';
import {
  computeAutoScrollDelta,
  computeGridReorderIndex,
  formatReorderAnnouncement,
  reorderArray,
} from '../src/lib/touchReorder';
import type { SourceDocument, WorkspacePage } from '../src/types/studio';

function makeDoc(id: string): SourceDocument {
  return {
    id,
    name: `${id}.png`,
    format: 'png',
    sizeBytes: 128,
    pageCount: 1,
    bytes: new Uint8Array([1, 2, 3]),
  };
}

function makePage(id: string, docId: string, blobUrl: string): WorkspacePage {
  return {
    id,
    docId,
    sourceName: `${id}.png`,
    sourceFormat: 'png',
    sourcePageIndex: 0,
    width: 600,
    height: 800,
    rotation: 0,
    thumbnailUrl: blobUrl,
  };
}

describe('Undo/Redo workspace history & selectedIds/previewPageId pruning', () => {
  it('retains blob URLs across delete so Undo restores valid thumbnails, and evicts when unreferenced', () => {
    const doc1 = makeDoc('d1');
    const doc2 = makeDoc('d2');
    const p1 = makePage('p1', 'd1', 'blob:page-1');
    const p2 = makePage('p2', 'd2', 'blob:page-2');

    let state = createInitialHistoryState();
    const added = pushWorkspaceSnapshot(state, {
      label: 'Add 2 pages',
      pages: [p1, p2],
      documents: [doc1, doc2],
    });
    state = added.nextState;
    expect(added.evictedBlobUrls).toEqual([]);

    // Delete p2: blob:page-2 is still referenced in `past` for Undo!
    const deleted = pushWorkspaceSnapshot(state, {
      label: 'Delete p2',
      pages: [p1],
      documents: [doc1, doc2],
    });
    expect(deleted.evictedBlobUrls).toEqual([]);
    state = deleted.nextState;
    expect(state.present.pages.map((p) => p.id)).toEqual(['p1']);

    // Undo restores p2 with its original thumbnailUrl reference intact
    const undone = undoWorkspaceHistory(state);
    expect(undone.present.pages.map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(undone.present.pages[1].thumbnailUrl).toBe('blob:page-2');

    // Redo re-applies deletion
    const redone = redoWorkspaceHistory(undone);
    expect(redone.present.pages.map((p) => p.id)).toEqual(['p1']);
  });

  it('caps history at MAX_HISTORY_STEPS (40) and reports evicted blob URLs when rolled off', () => {
    expect(MAX_HISTORY_STEPS).toBeGreaterThanOrEqual(25);
    let state = createInitialHistoryState();
    const doc = makeDoc('d0');
    state = pushWorkspaceSnapshot(state, {
      label: 'Add ephemeral page',
      pages: [makePage('ephemeral', 'd0', 'blob:ephemeral-0')],
      documents: [doc],
    }).nextState;

    let evictedSeen = false;
    for (let i = 1; i <= MAX_HISTORY_STEPS + 2; i++) {
      const d = makeDoc(`d-${i}`);
      const res = pushWorkspaceSnapshot(state, {
        label: `Step ${i}`,
        pages: [makePage(`p-${i}`, `d-${i}`, `blob:step-${i}`)],
        documents: [d],
      });
      if (res.evictedBlobUrls.includes('blob:ephemeral-0')) {
        evictedSeen = true;
      }
      state = res.nextState;
    }
    expect(state.past.length).toBe(MAX_HISTORY_STEPS);
    expect(evictedSeen).toBe(true);
  });

  it('prunes stale selectedIds and previewPageId when Undo/Redo changes active pages', () => {
    const p1 = makePage('p1', 'd1', 'blob:1');
    const p2 = makePage('p2', 'd2', 'blob:2');
    const selected = new Set(['p1', 'p2', 'p3-deleted']);

    const reconciled = reconcileWorkspaceUiState([p1], selected, 'p2');
    expect([...reconciled.selectedIds]).toEqual(['p1']);
    expect(reconciled.previewPageId).toBeNull();

    const keptPreview = reconcileWorkspaceUiState([p1, p2], selected, 'p2');
    expect([...keptPreview.selectedIds]).toEqual(['p1', 'p2']);
    expect(keptPreview.previewPageId).toBe('p2');
  });
});

describe('Web Share API file sharing helper (iOS Mobile Safari)', () => {
  it('invokes navigator.share({ files }) when navigator.canShare supports files', async () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const shareSpy = vi.fn().mockResolvedValue(undefined);
    const canShareSpy = vi.fn().mockReturnValue(true);

    expect(
      canShareExportedFile(blob, 'packet.pdf', 'application/pdf', {
        share: shareSpy,
        canShare: canShareSpy,
      })
    ).toBe(true);

    const outcome = await shareExportedFile(blob, 'packet.pdf', 'application/pdf', {
      share: shareSpy,
      canShare: canShareSpy,
    });
    expect(outcome).toBe('shared');
    expect(shareSpy).toHaveBeenCalledTimes(1);
    const arg = shareSpy.mock.calls[0][0];
    expect(arg.title).toBe('packet.pdf');
    expect(arg.files[0].name).toBe('packet.pdf');
  });

  it('treats AbortError (user dismissing iOS share sheet) as cancelled without throwing', async () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const abortErr = new Error('Share sheet dismissed');
    abortErr.name = 'AbortError';

    const outcome = await shareExportedFile(blob, 'packet.pdf', 'application/pdf', {
      canShare: () => true,
      share: () => Promise.reject(abortErr),
    });
    expect(outcome).toBe('cancelled');
  });

  it('returns unsupported cleanly when Web Share API is unavailable', async () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const outcome = await shareExportedFile(blob, 'packet.pdf', 'application/pdf', {});
    expect(outcome).toBe('unsupported');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('Pointer-Event 2D grid touch reorder helpers', () => {
  const twoColMobileRects = [
    { index: 0, left: 12, top: 120, width: 175, height: 240 },
    { index: 1, left: 200, top: 120, width: 175, height: 240 },
    { index: 2, left: 12, top: 380, width: 175, height: 240 },
    { index: 3, left: 200, top: 380, width: 175, height: 240 },
  ];

  it('resolves exact target card index across 2-column mobile grid coordinates', () => {
    expect(computeGridReorderIndex(twoColMobileRects, 260, 200, 0)).toBe(1);
    expect(computeGridReorderIndex(twoColMobileRects, 80, 460, 0)).toBe(2);
    expect(computeGridReorderIndex(twoColMobileRects, 280, 500, 0)).toBe(3);
    expect(reorderArray(['A', 'B', 'C', 'D'], 0, 2)).toEqual(['B', 'C', 'A', 'D']);
  });

  it('computes edge auto-scroll velocity near sticky header and sticky dock boundaries', () => {
    expect(
      computeAutoScrollDelta({ clientY: 75, topBoundary: 64, bottomBoundary: 760 })
    ).toBeLessThan(0);
    expect(
      computeAutoScrollDelta({ clientY: 745, topBoundary: 64, bottomBoundary: 760 })
    ).toBeGreaterThan(0);
    expect(
      computeAutoScrollDelta({ clientY: 400, topBoundary: 64, bottomBoundary: 760 })
    ).toBe(0);
    expect(formatReorderAnnouncement('scan.jpg', 0, 2, 4)).toBe(
      'Moved scan.jpg from page 1 to page 3 of 4.'
    );
  });
});
