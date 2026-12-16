import { describe, expect, it } from 'vitest';
import { validateWritePlan } from '../../src/adapters/editor-write';
import type { InlineTransition } from '../../src/engine/transform';

describe('validateWritePlan', () => {
  it('accepts exact non-overlapping range edits that produce the requested target', () => {
    const edits: InlineTransition[] = [
      { start: 4, end: 8, replacement: '****' },
      { start: 14, end: 18, replacement: '****' },
    ];
    expect(validateWritePlan('tel 1234 then 5678', 'tel **** then ****', edits)).toBe(true);
  });

  it('rejects offsets that overlap or move backwards', () => {
    const edits: InlineTransition[] = [
      { start: 2, end: 6, replacement: '****' },
      { start: 5, end: 8, replacement: '***' },
    ];
    expect(validateWritePlan('0123456789', '01****89', edits)).toBe(false);
  });

  it('rejects a target that differs outside the requested edits', () => {
    expect(validateWritePlan('alpha 1234 omega', 'changed **** omega', [
      { start: 6, end: 10, replacement: '****' },
    ])).toBe(false);
  });

  it('normalizes only CRLF and non-breaking spaces', () => {
    expect(validateWritePlan('alpha\r\n1234', 'alpha\n****', [
      { start: 7, end: 11, replacement: '****' },
    ])).toBe(true);
    expect(validateWritePlan('alpha  1234', 'alpha ****', [
      { start: 7, end: 11, replacement: '****' },
    ])).toBe(false);
  });
});
