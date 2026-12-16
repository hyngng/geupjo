// 텍스트 교체 스윕이 칠할 원본·목표 구간을 계산한다. DOM 없이 동작한다.

import type { InlineTransition } from '../../src/engine/transform';

export interface SweepRange {
  start: number;
  end: number;
}

function validEdits(textLength: number, edits: InlineTransition[]): InlineTransition[] {
  const ordered = [...edits]
    .filter((edit) => edit.start >= 0 && edit.start <= edit.end && edit.end <= textLength)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const valid: InlineTransition[] = [];
  let cursor = 0;
  for (const edit of ordered) {
    if (edit.start < cursor) continue;
    valid.push(edit);
    cursor = edit.end;
  }
  return valid;
}

/** 기준 텍스트에 유효한 범위 편집만 순서대로 적용한 결과를 만든다. */
export function applySweepEdits(text: string, edits: InlineTransition[]): string {
  let out = '';
  let cursor = 0;
  for (const edit of validEdits(text.length, edits)) {
    out += text.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  return out + text.slice(cursor);
}

/** 원본에서 가릴 구간과 바뀐 뒤 드러날 구간을 함께 계산한다. */
export function sweepRanges(text: string, edits: InlineTransition[]): { source: SweepRange[]; target: SweepRange[] } {
  const source: SweepRange[] = [];
  const target: SweepRange[] = [];
  let delta = 0;
  for (const edit of validEdits(text.length, edits)) {
    if (edit.end > edit.start) source.push({ start: edit.start, end: edit.end });
    if (edit.replacement.length > 0) {
      const start = edit.start + delta;
      target.push({ start, end: start + edit.replacement.length });
    }
    delta += edit.replacement.length - (edit.end - edit.start);
  }
  return { source, target };
}
