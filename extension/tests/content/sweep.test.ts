import { describe, expect, it } from 'vitest';
import type { InlineTransition } from '../../src/engine/transform';
import { applySweepEdits, sweepRanges } from '../../entrypoints/content/sweep';

describe('sweep edits', () => {
  it('applies ordered range edits to build the target text', () => {
    const source = '연락처 010-1234-5678, 이름 가상인물';
    const edits: InlineTransition[] = [
      { start: 4, end: 17, replacement: '010-****-5678' },
      { start: 22, end: 26, replacement: '가***' },
    ];
    const target = applySweepEdits(source, edits);
    expect(target).toBe('연락처 010-****-5678, 이름 가***');
  });

  it('maps source and target ranges across length changes and multiple edits', () => {
    const source = '010-1234-5678 / 가상인물 / 서울특별시 테스트구';
    const edits: InlineTransition[] = [
      { start: 0, end: 13, replacement: '010-****-5678' },
      { start: 16, end: 20, replacement: '가***' },
      { start: 23, end: 33, replacement: '주소' },
    ];
    const ranges = sweepRanges(source, edits);
    expect(ranges.source).toEqual([
      { start: 0, end: 13 },
      { start: 16, end: 20 },
      { start: 23, end: 33 },
    ]);
    expect(ranges.target).toEqual([
      { start: 0, end: 13 },
      { start: 16, end: 20 },
      { start: 23, end: 25 },
    ]);
    const target = applySweepEdits(source, edits);
    expect(target).toBe('010-****-5678 / 가*** / 주소');
    expect(ranges.target.map(({ start, end }) => target.slice(start, end))).toEqual(['010-****-5678', '가***', '주소']);
  });

  it('keeps only source range for deletions and target range for insertions', () => {
    const deletion = sweepRanges('abcdef', [{ start: 1, end: 3, replacement: '' }]);
    expect(deletion).toEqual({ source: [{ start: 1, end: 3 }], target: [] });

    const insertion = sweepRanges('abcdef', [{ start: 2, end: 2, replacement: 'XY' }]);
    expect(insertion).toEqual({ source: [], target: [{ start: 2, end: 4 }] });
  });

  it('ignores overlapping or out-of-range edits consistently', () => {
    const source = 'abcdef';
    const edits: InlineTransition[] = [
      { start: 1, end: 4, replacement: 'X' },
      { start: 3, end: 5, replacement: 'Y' },
      { start: 6, end: 9, replacement: 'Z' },
    ];
    expect(applySweepEdits(source, edits)).toBe('aXef');
    expect(sweepRanges(source, edits)).toEqual({
      source: [{ start: 1, end: 4 }],
      target: [{ start: 1, end: 2 }],
    });
  });
});
