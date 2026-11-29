import { describe, expect, it } from 'vitest';
import {
  chunkPageIndices,
  parsePageRangeExpression,
  sanitizeOutputStem,
  sortFilesNaturally,
} from '../src/lib/pageRanges';

describe('pageRanges & natural filename sorting', () => {
  it('sorts numbered filenames naturally (page2 before page10)', () => {
    const input = [
      { name: 'scan_10.jpg' },
      { name: 'scan_2.jpg' },
      { name: 'scan_1.jpg' },
      { name: 'scan_20.jpg' },
    ];
    expect(sortFilesNaturally(input).map((f) => f.name)).toEqual([
      'scan_1.jpg',
      'scan_2.jpg',
      'scan_10.jpg',
      'scan_20.jpg',
    ]);
  });

  it('parses complex 1-based inclusive ranges and preserves requested order', () => {
    const res = parsePageRangeExpression('1-3, 5, 8-9', 10);
    expect(res.valid).toBe(true);
    expect(res.parsed?.indices).toEqual([0, 1, 2, 4, 7, 8]);
    expect(res.parsed?.segments.map((s) => s.label)).toEqual(['1-3', '5', '8-9']);
  });

  it('treats empty range as all pages by default and rejects empty when disallowed', () => {
    const allow = parsePageRangeExpression('   ', 4);
    expect(allow.valid).toBe(true);
    expect(allow.parsed?.indices).toEqual([0, 1, 2, 3]);

    const disallow = parsePageRangeExpression(' ', 4, { allowEmptyAsAll: false });
    expect(disallow.valid).toBe(false);
    expect(disallow.error).toMatch(/at least one page/i);
  });

  it('deduplicates overlapping ranges when deduplicate=true', () => {
    const res = parsePageRangeExpression('1-3, 2-4', 5, { deduplicate: true });
    expect(res.valid).toBe(true);
    expect(res.parsed?.indices).toEqual([0, 1, 2, 3]);
  });

  it('returns clear validation errors for 0, descending ranges, out-of-bounds, and malformed tokens', () => {
    expect(parsePageRangeExpression('0', 5).valid).toBe(false);
    expect(parsePageRangeExpression('4-2', 5).error).toMatch(/descending/i);
    expect(parsePageRangeExpression('1-7', 5).error).toMatch(/exceeds workspace page count/i);
    expect(parsePageRangeExpression('abc', 5).error).toMatch(/malformed/i);
    expect(parsePageRangeExpression('1, ,3', 5).error).toMatch(/empty range segment/i);
  });

  it('chunks pages into fixed-size groups and sanitizes output stems', () => {
    const chunks = chunkPageIndices(5, 2);
    expect(chunks).toEqual([
      { label: '1-2', indices: [0, 1] },
      { label: '3-4', indices: [2, 3] },
      { label: '5', indices: [4] },
    ]);

    expect(sanitizeOutputStem('  My Invoice:2026.pdf ')).toBe('My-Invoice-2026');
    expect(sanitizeOutputStem('...pdf', 'fallback-doc')).toBe('fallback-doc');
  });
});
