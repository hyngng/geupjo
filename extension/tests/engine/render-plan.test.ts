import { describe, expect, it } from 'vitest';
import { detectSync } from '../../src/engine';
import { applyChoices, decisionKey, diffEdits, mapRange, renderPlan, ReplacementMap, type Choice } from '../../src/engine/transform';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import type { Detection } from '../../src/shared/types';

// 모두 가짜 값이다.
const opts = { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set<string>() };
const base = 'contact 010-1234-5678';
const found = detectSync(base, opts);
const key = decisionKey(found[0]!);

describe('renderPlan', () => {
  it('선택이 없으면 기준 텍스트를 그대로 돌려준다', () => {
    expect(renderPlan(base, found, new Map()).text).toBe(base);
  });

  it('마스킹과 일반화를 같은 기준에서 만든다', () => {
    expect(renderPlan(base, found, new Map([[key, 'mask']])).text).toBe('contact 010-****-****');
    expect(renderPlan(base, found, new Map([[key, 'generalize']])).text).toBe('contact [전화번호]');
  });

  it('원문으로 다시 바꾸면 저널 없이 기준 텍스트로 돌아간다', () => {
    const decisions = new Map<string, Choice>([[key, 'mask']]);
    expect(renderPlan(base, found, decisions).text).not.toBe(base);
    decisions.set(key, 'keep');
    expect(renderPlan(base, found, decisions).text).toBe(base);
  });

  it('같은 선택을 몇 번 렌더해도 결과가 같다', () => {
    const decisions = new Map([[key, 'mask' as const]]);
    const first = renderPlan(base, found, decisions).text;
    expect(renderPlan(base, found, decisions).text).toBe(first);
  });

  it('겹치는 항목은 한 번만 적용한다', () => {
    const make = (start: number, end: number, text: string): Detection => ({
      type: 'name', level: 'L1', start, end, text, score: 1, reason: '가짜',
    });
    const items = [make(0, 3, '가나다'), make(2, 5, '다나라')];
    const decisions = new Map(items.map((d) => [decisionKey(d), 'mask' as const]));
    expect(renderPlan('가나다나라', items, decisions).edits).toHaveLength(1);
  });
});

describe('diffEdits', () => {
  it('서로 떨어진 변경 구간을 각각 편집으로 만든다', () => {
    expect(diffEdits(base, 'contact 010-****-****')).toEqual([
      { start: 12, end: 16, replacement: '****' },
      { start: 17, end: 21, replacement: '****' },
    ]);
  });

  it('같은 텍스트는 편집이 없다', () => {
    expect(diffEdits(base, base)).toEqual([]);
  });
});

describe('mapRange', () => {
  const edits = [{ start: 8, end: 21, replacement: '[전화번호]' }];

  it('바뀐 구간 안의 좌표를 새 길이로 옮긴다', () => {
    expect(mapRange(8, 21, edits)).toEqual({ start: 8, end: 14 });
  });

  it('뒤에 있는 좌표만큼 밀어 준다', () => {
    expect(mapRange(0, 8, edits)).toEqual({ start: 0, end: 8 });
    expect(mapRange(23, 30, edits)).toEqual({ start: 16, end: 23 });
  });

  it('치환어가 원래 단어보다 길어도 치환어 전체를 가리킨다 (가천대 → [대학교])', () => {
    const longer = [{ start: 3, end: 6, replacement: '[대학교]' }, { start: 11, end: 14, replacement: '[이름1]' }];
    // '저는 가천대 다니는 김민준이고' → '저는 [대학교] 다니는 [이름1]이고'
    expect(mapRange(3, 6, longer)).toEqual({ start: 3, end: 8 });
    expect(mapRange(11, 14, longer)).toEqual({ start: 13, end: 18 });
  });
});

describe('applyChoices', () => {
  it('기존 호출부도 renderPlan과 같은 결과를 준다', () => {
    const items = found.map((detection) => ({ detection, choice: 'mask' as const }));
    expect(applyChoices(base, items, new ReplacementMap())).toBe('contact 010-****-****');
  });
});
