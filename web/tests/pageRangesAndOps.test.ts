import { describe, expect, it } from 'vitest';
import {
  buildBurstGroups,
  buildEveryNGroups,
  formatIndicesAsRange,
  parseSelectionRange,
  parseSplitRangeGroups,
} from '../src/lib/pageRanges';
import {
  duplicatePageById,
  hasInterleavedPages,
  insertBlankPage,
  moveArrayItem,
  reorderDocumentsAndPages,
  rotatePagesByIds,
  sortWorkspaceItems,
} from '../src/lib/workspaceOps';
import type { StudioDocument, StudioPageItem } from '../src/types/studio';

function makeDoc(id: string, name: string): StudioDocument {
  return {
    id,
    name,
    kind: 'pdf',
    formatLabel: 'PDF',
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    rawBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46]),
    pageCount: 2,
    addedAt: 1,
  };
}

function makePage(id: string, docId: string, docName: string, pageIdx = 0): StudioPageItem {
  return {
    id,
    docId,
    docName,
    kind: 'pdf-page',
    formatLabel: 'PDF',
    sourcePageIndex: pageIdx,
    width: 595,
    height: 842,
    rotation: 0,
    thumbnailUrl: 'data:image/png;base64,AA==',
    selected: true,
  };
}

describe('pageRanges', () => {
  it('parses human-friendly 1-based page selections and deduplicates', () => {
    const res = parseSelectionRange('3, 1-2, 5, 2', 6);
    expect(res.error).toBeNull();
    expect(res.indices).toEqual([0, 1, 2, 4]);
  });

  it('rejects out-of-bounds, inverted, and malformed page tokens', () => {
    expect(parseSelectionRange('1-8', 5).error).toMatch(/out of bounds/i);
    expect(parseSelectionRange('0', 5).error).toMatch(/out of bounds/i);
    expect(parseSelectionRange('4-2', 5).error).toMatch(/start <= end/i);
    expect(parseSelectionRange('abc', 5).error).toMatch(/invalid range token/i);
  });

  it('parses custom split range groups into distinct output definitions', () => {
    const res = parseSplitRangeGroups('1-2, 3-5, 6', 6);
    expect(res.error).toBeNull();
    expect(res.groups).toEqual([
      { label: 'p1-2', indices: [0, 1] },
      { label: 'p3-5', indices: [2, 3, 4] },
      { label: 'p6', indices: [5] },
    ]);
  });

  it('builds every-N and burst groups accurately', () => {
    expect(buildEveryNGroups(5, 2)).toEqual([
      { label: 'p1-2', indices: [0, 1] },
      { label: 'p3-4', indices: [2, 3] },
      { label: 'p5', indices: [4] },
    ]);

    expect(buildBurstGroups(3)).toEqual([
      { label: 'page-01', indices: [0] },
      { label: 'page-02', indices: [1] },
      { label: 'page-03', indices: [2] },
    ]);
  });

  it('formats 0-based indices into compact range strings', () => {
    expect(formatIndicesAsRange([0, 1, 2, 4, 7, 8])).toBe('1-3, 5, 8-9');
    expect(formatIndicesAsRange([])).toBe('');
  });
});

describe('workspaceOps', () => {
  it('moves array items immutably and handles boundary no-ops', () => {
    expect(moveArrayItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveArrayItem(['a', 'b'], -1, 1)).toEqual(['a', 'b']);
  });

  it('reorders whole documents and regroups their associated pages', () => {
    const docs = [makeDoc('d1', '01-first.pdf'), makeDoc('d2', '02-second.pdf')];
    const pages = [
      makePage('p1', 'd1', '01-first.pdf', 0),
      makePage('p2', 'd1', '01-first.pdf', 1),
      makePage('p3', 'd2', '02-second.pdf', 0),
    ];

    const res = reorderDocumentsAndPages(docs, pages, 1, 0);
    expect(res.documents.map((d) => d.id)).toEqual(['d2', 'd1']);
    expect(res.pages.map((p) => p.id)).toEqual(['p3', 'p1', 'p2']);
  });

  it('detects interleaved pages across documents', () => {
    const nonInterleaved = [
      makePage('p1', 'd1', 'a.pdf', 0),
      makePage('p2', 'd1', 'a.pdf', 1),
      makePage('p3', 'd2', 'b.pdf', 0),
    ];
    expect(hasInterleavedPages(nonInterleaved)).toBe(false);

    const interleaved = [
      makePage('p1', 'd1', 'a.pdf', 0),
      makePage('p3', 'd2', 'b.pdf', 0),
      makePage('p2', 'd1', 'a.pdf', 1),
    ];
    expect(hasInterleavedPages(interleaved)).toBe(true);
  });

  it('sorts A-Z, Z-A, and reverses in natural numeric order', () => {
    const docs = [makeDoc('d10', 'scan10.jpg'), makeDoc('d2', 'scan2.jpg')];
    const pages = [makePage('p10', 'd10', 'scan10.jpg', 0), makePage('p2', 'd2', 'scan2.jpg', 0)];

    const asc = sortWorkspaceItems(docs, pages, 'asc', 'pages');
    expect(asc.pages.map((p) => p.id)).toEqual(['p2', 'p10']);

    const desc = sortWorkspaceItems(docs, asc.pages, 'desc', 'pages');
    expect(desc.pages.map((p) => p.id)).toEqual(['p10', 'p2']);

    const rev = sortWorkspaceItems(docs, desc.pages, 'reverse', 'pages');
    expect(rev.pages.map((p) => p.id)).toEqual(['p2', 'p10']);
  });

  it('rotates CW/CCW wrapping cleanly across 0/90/180/270, duplicates, and inserts blank pages', () => {
    const pages = [makePage('p1', 'd1', 'a.pdf', 0)];
    const r1 = rotatePagesByIds(pages, new Set(['p1']), -90);
    expect(r1[0].rotation).toBe(270);
    const r2 = rotatePagesByIds(r1, new Set(['p1']), 90);
    expect(r2[0].rotation).toBe(0);

    const dup = duplicatePageById(r2, 'p1');
    expect(dup).toHaveLength(2);
    expect(dup[1].id).not.toBe('p1');

    const withBlank = insertBlankPage(dup, 0);
    expect(withBlank).toHaveLength(3);
    expect(withBlank[1].kind).toBe('blank');
  });
});
