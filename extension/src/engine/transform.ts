// 탐지 결과와 사용자 선택으로 순수한 텍스트 변환 계획을 만든다.

import type { Detection } from '../shared/types';

export type Choice = 'mask' | 'generalize' | 'keep';
export interface InlineTransition { start: number; end: number; replacement: string }

function keepLast(value: string, keep: number): string {
  const digits = value.replace(/\D/g, '');
  const tail = digits.slice(-keep);
  return value.replace(/\d/g, '*').replace(new RegExp(`\\*{${keep}}$`), tail);
}

function maskName(value: string): string {
  let keptFirstLetter = false;
  return Array.from(value, (character) => {
    if (/\s/u.test(character)) return character;
    if (!keptFirstLetter) { keptFirstLetter = true; return character; }
    return 'x';
  }).join('');
}

function maskAll(value: string): string {
  return Array.from(value, () => 'x').join('');
}

export function mask(d: Detection): string {
  switch (d.type) {
    case 'phone':
      return d.text.replace(/^(\d{2,3})([-. ]?)\d{3,4}([-. ]?)\d{4}$/, '$1$2****$3****');
    case 'rrn':
      return d.text.replace(/^(\d{6})([- ]?)\d{7}$/, '$1$2*******');
    case 'card':
    case 'account':
    case 'passport':
    case 'invoice':
      return keepLast(d.text, 4);
    case 'email': {
      const [id = '', domain = ''] = d.text.split('@');
      return `${id.charAt(0)}***@${domain}`;
    }
    case 'vehicle':
      // 12가3456 → 12가****, 서울12가3456 → 서울12가****
      return d.text.replace(/\d{4}$/, '****');
    case 'apiKey': {
      // 설계 문서 5-5: sk-**** (접두사만 남겨 어떤 서비스 키였는지는 알 수 있게)
      const prefix = /^(sk-ant-|sk-proj-|sk-|gh[pousr]_|github_pat_|AKIA|ASIA|AIza|xox[abprs]-|(?:sk|rk)_(?:live|test)_|eyJ)/.exec(d.text)?.[0] ?? '';
      return `${prefix}****`;
    }
    case 'name':
      return maskName(d.text);
    case 'birthdate':
      return d.text.replace(/\p{Decimal_Number}/gu, '*');
    case 'address':
      return maskAll(d.text);
    case 'company':
    case 'school':
      return maskAll(d.text);
    default: {
      const exhaustive: never = d.type;
      return exhaustive;
    }
  }
}

/** 일반화를 제공하지 않는 종류는 null */
export function generalize(d: Detection): string | null {
  switch (d.type) {
    case 'phone': return '[전화번호]';
    case 'email': return '[이메일]';
    case 'name': return maskName(d.text);
    case 'company': return '회사';
    case 'school': return '학교';
    case 'address': return '주소';
    case 'birthdate': return d.text.replace(/\p{Decimal_Number}/gu, '*');
    case 'rrn': return ageBandFromRrn(d.text);
    case 'vehicle': return '[차량번호]';
    case 'apiKey': return '[API_KEY]';
    case 'invoice': return '[송장번호]';
    case 'card':
    case 'account':
    case 'passport':
      return null;
    default: {
      const exhaustive: never = d.type;
      return exhaustive;
    }
  }
}

/** Generalization is a contextual (L2) option only; format matches remain mask-only. */
export function supportsGeneralization(d: Detection): boolean {
  return d.level === 'L2' && generalize(d) !== null;
}

export function replacementFor(detection: Detection, choice: Choice): string | null {
  if (choice === 'keep') return null;
  return choice === 'mask' || !supportsGeneralization(detection)
    ? mask(detection)
    : generalize(detection) ?? mask(detection);
}

function ageBandFromRrn(rrn: string): string {
  const yy = Number(rrn.slice(0, 2));
  const g = Number(rrn.replace(/\D/g, '')[6]);
  const year = ([1, 2, 5, 6].includes(g) ? 1900 : 2000) + yy;
  const age = new Date().getFullYear() - year;
  const decade = Math.floor(age / 10) * 10;
  const part = age % 10 < 4 ? '초반' : age % 10 < 7 ? '중반' : '후반';
  return `${decade}대 ${part}`;
}

/** 한 항목의 선택을 가리키는 키. 같은 기준 텍스트 안에서만 유효하다. */
export type DecisionMap = Map<string, Choice>;

export function decisionKey(d: Detection): string {
  return `${d.type}:${d.start}:${d.end}`;
}

/**
 * 기준 텍스트와 선택 목록으로 결과 텍스트를 다시 만든다.
 * 증분 수정·되돌리기 저널 없이 항상 기준 텍스트에서 다시 계산하므로 몇 번을 바꿔도 결과가 같다.
 * 브라우저 API를 쓰지 않아 단위 테스트로 검증한다.
 */
export function renderPlan(
  baseText: string,
  detections: Detection[],
  decisions: DecisionMap,
): { text: string; edits: InlineTransition[] } {
  const edits: InlineTransition[] = [];
  for (const d of [...detections].sort((a, b) => a.start - b.start)) {
    const choice = decisions.get(decisionKey(d));
    if (choice !== 'mask' && choice !== 'generalize') continue;
    if (d.start < 0 || d.end > baseText.length || d.end <= d.start) continue;
    if (edits.length && d.start < edits[edits.length - 1]!.end) continue; // 겹치는 항목은 한 번만
    const replacement = replacementFor(d, choice);
    if (replacement === null || replacement === d.text) continue;
    edits.push({ start: d.start, end: d.end, replacement });
  }

  let text = '';
  let cursor = 0;
  for (const edit of edits) {
    text += baseText.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  return { text: text + baseText.slice(cursor), edits };
}

/** 두 텍스트의 바뀐 구간만 여러 개의 편집으로 만든다. */
export function diffEdits(before: string, after: string): InlineTransition[] {
  if (before === after) return [];

  // Myers diff keeps unchanged text between separate sensitive values out of the
  // rolling animation. Transformation edits are normally small; cap the search
  // so a large unrelated rewrite never blocks input handling.
  const n = before.length;
  const m = after.length;
  const maxDistance = Math.min(n + m, 512);
  const trace: Map<number, number>[] = [];
  let frontier = new Map<number, number>([[1, 0]]);
  let distance = -1;

  for (let d = 0; d <= maxDistance; d++) {
    trace.push(new Map(frontier));
    let reachedEnd = false;
    for (let k = -d; k <= d; k += 2) {
      const down = k === -d || (k !== d && (frontier.get(k - 1) ?? -1) < (frontier.get(k + 1) ?? -1));
      let x = down ? (frontier.get(k + 1) ?? 0) : (frontier.get(k - 1) ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && before[x] === after[y]) { x++; y++; }
      frontier.set(k, x);
      if (x >= n && y >= m) { distance = d; reachedEnd = true; break; }
    }
    if (reachedEnd) break;
  }

  // If the strings are radically different, skip animation rather than treating
  // the entire editor contents as one changed block.
  if (distance < 0) return [];

  const reversed: ('equal' | 'delete' | 'insert')[] = [];
  let x = n;
  let y = m;
  for (let d = distance; d > 0; d--) {
    const previous = trace[d]!;
    const k = x - y;
    const down = k === -d || (k !== d && (previous.get(k - 1) ?? -1) < (previous.get(k + 1) ?? -1));
    const previousK = down ? k + 1 : k - 1;
    const previousX = previous.get(previousK) ?? 0;
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) { reversed.push('equal'); x--; y--; }
    if (x === previousX) { reversed.push('insert'); y--; }
    else { reversed.push('delete'); x--; }
  }
  while (x > 0 && y > 0) { reversed.push('equal'); x--; y--; }
  while (x-- > 0) reversed.push('delete');
  while (y-- > 0) reversed.push('insert');
  reversed.reverse();

  const edits: InlineTransition[] = [];
  let beforeOffset = 0;
  let active: InlineTransition | null = null;
  let afterOffset = 0;
  const flush = () => {
    if (active) edits.push(active);
    active = null;
  };
  for (const op of reversed) {
    if (op === 'equal') {
      flush(); beforeOffset++; afterOffset++;
    } else {
      active ??= { start: beforeOffset, end: beforeOffset, replacement: '' };
      if (op === 'delete') { beforeOffset++; active.end = beforeOffset; }
      else { active.replacement += after[afterOffset++]; }
    }
  }
  flush();
  return edits;
}

/** 기준 텍스트 좌표를 현재 렌더된 텍스트 좌표로 옮긴다. (편집기는 기준 좌표를 모른다) */
export function mapRange(start: number, end: number, edits: InlineTransition[]): { start: number; end: number } {
  let shift = 0;
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    // 겹침은 기준 텍스트 좌표끼리 판단한다. 렌더 좌표와 섞으면 뒤 항목이 앞 편집에 잘못 매칭된다.
    if (end <= edit.start) break;
    if (start >= edit.end) {
      shift += edit.replacement.length - (edit.end - edit.start);
      continue;
    }
    const overlapStart = Math.max(start, edit.start);
    const overlapEnd = Math.min(end, edit.end);
    const renderedStart = overlapStart === edit.start
      ? edit.start + shift
      : edit.start + shift + (overlapStart - edit.start);
    const renderedEnd = overlapEnd === edit.end
      ? edit.start + shift + edit.replacement.length
      : renderedStart + (overlapEnd - overlapStart);
    return { start: renderedStart, end: renderedEnd };
  }
  return { start: start + shift, end: end + shift };
}

/**
 * Build editor write ranges from the stable detection spans, independent of the
 * character diff used to animate the transition. Both plans use baseText
 * coordinates; returned ranges use sourceText coordinates.
 */
export function planTransitionEdits(
  baseText: string,
  sourceText: string,
  targetText: string,
  sourcePlan: InlineTransition[],
  targetPlan: InlineTransition[],
): InlineTransition[] | null {
  const render = (edits: InlineTransition[]): string | null => {
    let cursor = 0;
    let result = '';
    for (const edit of edits) {
      if (!Number.isInteger(edit.start) || !Number.isInteger(edit.end) ||
          edit.start < cursor || edit.end <= edit.start || edit.end > baseText.length) return null;
      result += baseText.slice(cursor, edit.start) + edit.replacement;
      cursor = edit.end;
    }
    return result + baseText.slice(cursor);
  };

  if (render(sourcePlan) !== sourceText || render(targetPlan) !== targetText) return null;

  const bySpan = new Map<string, { start: number; end: number }>();
  for (const edit of [...sourcePlan, ...targetPlan]) {
    bySpan.set(`${edit.start}:${edit.end}`, { start: edit.start, end: edit.end });
  }

  const targetBySpan = new Map(targetPlan.map((edit) => [`${edit.start}:${edit.end}`, edit.replacement]));
  const writeEdits: InlineTransition[] = [];
  for (const span of [...bySpan.values()].sort((a, b) => a.start - b.start)) {
    const sourceRange = mapRange(span.start, span.end, sourcePlan);
    const before = sourceText.slice(sourceRange.start, sourceRange.end);
    const after = targetBySpan.get(`${span.start}:${span.end}`) ?? baseText.slice(span.start, span.end);
    if (before !== after) writeEdits.push({ start: sourceRange.start, end: sourceRange.end, replacement: after });
  }

  let cursor = 0;
  let written = '';
  for (const edit of writeEdits) {
    if (edit.start < cursor || edit.end <= edit.start || edit.end > sourceText.length) return null;
    written += sourceText.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  written += sourceText.slice(cursor);
  return written === targetText ? writeEdits : null;
}

/** 기존 호출부를 위한 얇은 래퍼. 동작은 renderPlan과 같다. */
export function applyChoices(
  text: string,
  items: { detection: Detection; choice: Choice }[],
): string {
  const decisions: DecisionMap = new Map(items.map(({ detection, choice }) => [decisionKey(detection), choice]));
  return renderPlan(text, items.map((item) => item.detection), decisions).text;
}
