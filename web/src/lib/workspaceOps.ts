import type { StudioDocument, StudioPageItem } from '../types/studio';
import { rotateAngle } from './exif';
import { bytesToDataUrl } from './imageCodecs';

let idCounter = 1;
export function createUid(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export function moveArrayItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function reorderDocumentsAndPages(
  documents: readonly StudioDocument[],
  pages: readonly StudioPageItem[],
  fromDocIndex: number,
  toDocIndex: number,
): { documents: StudioDocument[]; pages: StudioPageItem[] } {
  const nextDocs = moveArrayItem(documents, fromDocIndex, toDocIndex);
  const pagesByDoc = new Map<string, StudioPageItem[]>();
  const orphanPages: StudioPageItem[] = [];

  for (const page of pages) {
    if (page.kind === 'blank') {
      orphanPages.push(page);
      continue;
    }
    const list = pagesByDoc.get(page.docId) ?? [];
    list.push(page);
    pagesByDoc.set(page.docId, list);
  }

  const nextPages: StudioPageItem[] = [];
  for (const doc of nextDocs) {
    const group = pagesByDoc.get(doc.id);
    if (group) {
      nextPages.push(...group);
    }
  }
  nextPages.push(...orphanPages);

  return { documents: nextDocs, pages: nextPages };
}

export function sortWorkspaceItems(
  documents: readonly StudioDocument[],
  pages: readonly StudioPageItem[],
  direction: 'asc' | 'desc' | 'reverse',
  viewMode: 'pages' | 'documents',
): { documents: StudioDocument[]; pages: StudioPageItem[] } {
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  if (direction === 'reverse') {
    if (viewMode === 'documents') {
      const nextDocs = [...documents].reverse();
      const grouped = new Map<string, StudioPageItem[]>();
      const blanks: StudioPageItem[] = [];
      for (const p of pages) {
        if (p.kind === 'blank') {
          blanks.push(p);
        } else {
          const arr = grouped.get(p.docId) ?? [];
          arr.push(p);
          grouped.set(p.docId, arr);
        }
      }
      const nextPages: StudioPageItem[] = [];
      for (const doc of nextDocs) {
        nextPages.push(...(grouped.get(doc.id) ?? []));
      }
      nextPages.push(...blanks);
      return { documents: nextDocs, pages: nextPages };
    }
    return { documents: [...documents], pages: [...pages].reverse() };
  }

  const mult = direction === 'asc' ? 1 : -1;

  if (viewMode === 'documents') {
    const nextDocs = [...documents].sort((a, b) => mult * collator.compare(a.name, b.name));
    const grouped = new Map<string, StudioPageItem[]>();
    const blanks: StudioPageItem[] = [];
    for (const p of pages) {
      if (p.kind === 'blank') {
        blanks.push(p);
      } else {
        const arr = grouped.get(p.docId) ?? [];
        arr.push(p);
        grouped.set(p.docId, arr);
      }
    }
    const nextPages: StudioPageItem[] = [];
    for (const doc of nextDocs) {
      nextPages.push(...(grouped.get(doc.id) ?? []));
    }
    nextPages.push(...blanks);
    return { documents: nextDocs, pages: nextPages };
  }

  const nextPages = [...pages].sort((a, b) => {
    const cmp = collator.compare(a.docName, b.docName);
    if (cmp !== 0) return mult * cmp;
    return mult * (a.sourcePageIndex - b.sourcePageIndex);
  });

  return { documents: [...documents], pages: nextPages };
}

export function rotatePagesByIds(
  pages: readonly StudioPageItem[],
  targetIds: Set<string>,
  deltaDegrees: 90 | -90,
): StudioPageItem[] {
  return pages.map((page) =>
    targetIds.has(page.id)
      ? { ...page, rotation: rotateAngle(page.rotation, deltaDegrees) }
      : page,
  );
}

export function duplicatePageById(
  pages: readonly StudioPageItem[],
  pageId: string,
): StudioPageItem[] {
  const idx = pages.findIndex((p) => p.id === pageId);
  if (idx < 0) return [...pages];
  const original = pages[idx];
  const clone: StudioPageItem = {
    ...original,
    id: createUid('page'),
    selected: false,
  };
  const next = [...pages];
  next.splice(idx + 1, 0, clone);
  return next;
}

export function createBlankPageItem(afterIndex?: number): {
  item: StudioPageItem;
  insertAt?: number;
} {
  const blankSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842" viewBox="0 0 210 297"><rect width="210" height="297" fill="#ffffff"/><rect x="14" y="14" width="182" height="269" rx="4" fill="none" stroke="#e2e8f0" stroke-dasharray="4 4" stroke-width="1.5"/></svg>`;
  const url = bytesToDataUrl(new TextEncoder().encode(blankSvg), 'image/svg+xml');
  const item: StudioPageItem = {
    id: createUid('blank'),
    docId: 'blank',
    docName: 'Blank Page',
    kind: 'blank',
    formatLabel: 'BLANK',
    sourcePageIndex: 0,
    width: 595.28,
    height: 841.89,
    rotation: 0,
    thumbnailUrl: url,
    previewUrl: url,
    selected: true,
  };
  return { item, insertAt: afterIndex };
}

export function insertBlankPage(
  pages: readonly StudioPageItem[],
  afterIndex?: number,
): StudioPageItem[] {
  const { item } = createBlankPageItem(afterIndex);
  if (afterIndex === undefined || afterIndex < 0 || afterIndex >= pages.length) {
    return [...pages, item];
  }
  const next = [...pages];
  next.splice(afterIndex + 1, 0, item);
  return next;
}

export function hasInterleavedPages(pages: readonly StudioPageItem[]): boolean {
  const finishedDocIds = new Set<string>();
  let lastDocId: string | null = null;
  for (const p of pages) {
    if (p.kind === 'blank') continue;
    if (p.docId !== lastDocId) {
      if (finishedDocIds.has(p.docId)) {
        return true;
      }
      if (lastDocId !== null) {
        finishedDocIds.add(lastDocId);
      }
      lastDocId = p.docId;
    }
  }
  return false;
}
