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

  it('L1 형식 탐지는 마스킹만 제공하고 일반화 선택은 마스킹으로 대체한다', () => {
    expect(renderPlan(base, found, new Map([[key, 'mask']])).text).toBe('contact 010-****-****');
    expect(renderPlan(base, found, new Map([[key, 'generalize']])).text).toBe('contact 010-****-****');
  });

  it('L2 문맥 탐지는 일반화 결과를 만든다', () => {
    const name: Detection = { type: 'name', level: 'L2', start: 0, end: 4, text: '가짜이름', score: 0.9, reason: '가짜 문맥 결과' };
    expect(renderPlan(name.text, [name], new Map([[decisionKey(name), 'generalize']])).text).toBe('[NAME]');
  });

  it('NER 유형은 모델 라벨명으로 일반화한다', () => {
    const cases: Array<[Detection['type'], string, string]> = [
      ['name', '가상인물', '[NAME]'],
      ['address', '가상로 10', '[ADDRESS]'],
      ['birthdate', '2000년 1월 2일', '[BIRTH]'],
    ];
    for (const [type, text, label] of cases) {
      const detection: Detection = { type, level: 'L2', start: 0, end: text.length, text, score: 0.9, reason: '가짜 NER 결과' };
      expect(renderPlan(text, [detection], new Map([[decisionKey(detection), 'generalize']])).text).toBe(label);
    }
  });

  it('L2 개인정보별 마스킹 형식을 보존하고 회사·학교 일반화는 한국어 항목명으로 바꾼다', () => {
    const cases: Array<[Detection['type'], string, 'mask' | 'generalize', string]> = [
      ['name', '가상 인물', 'mask', '가x xx'],
      ['birthdate', '2000년 1월 2일', 'mask', '****년 *월 *일'],
      ['address', '예시로 10', 'mask', 'xxxxxx'],
      ['company', '예시 회사', 'generalize', '회사'],
      ['school', '예시 학교', 'generalize', '학교'],
    ];
    for (const [type, text, choice, expected] of cases) {
      const detection: Detection = { type, level: 'L2', start: 0, end: text.length, text, score: 0.9, reason: '가짜 L2 결과' };
      expect(renderPlan(text, [detection], new Map([[decisionKey(detection), choice]])).text).toBe(expected);
    }
  });

  it('원문으로 다시 바꾸면 저널 없이 기준 텍스트로 돌아간다', () => {
    const decisions = new Map<string, Choice>([[key, 'mask']]);
    expect(renderPlan(base, found, decisions).text).not.toBe(base);
    decisions.set(key, 'keep');
    expect(renderPlan(base, found, decisions).text).toBe(base);
  });

  it('여러 감지 구간에서 원문→마스킹→원문과 원문→일반화→원문→일반화가 기준 텍스트에서 반복 재현된다', () => {
    const source = '연락처 010-1234-5678, 담당자 가상인물';
    const phone: Detection = { type: 'phone', level: 'L1', start: 4, end: 17, text: '010-1234-5678', score: 0.9, reason: '가짜 전화 형식' };
    const nameStart = source.indexOf('가상인물');
    const name: Detection = { type: 'name', level: 'L2', start: nameStart, end: nameStart + 4, text: '가상인물', score: 0.9, reason: '가짜 이름 문맥' };
    const detections = [phone, name];
    const decisions = new Map<string, Choice>();
    const render = () => renderPlan(source, detections, decisions).text;

    decisions.set(decisionKey(phone), 'mask');
    expect(render()).toBe('연락처 010-****-****, 담당자 가상인물');
    decisions.set(decisionKey(phone), 'keep');
    expect(render()).toBe(source);

    decisions.set(decisionKey(name), 'generalize');
    expect(render()).toBe('연락처 010-1234-5678, 담당자 [NAME]');
    decisions.set(decisionKey(name), 'keep');
    expect(render()).toBe(source);

    decisions.set(decisionKey(phone), 'mask');
    decisions.set(decisionKey(name), 'generalize');
    const first = render();
    decisions.set(decisionKey(phone), 'keep');
    decisions.set(decisionKey(name), 'keep');
    expect(render()).toBe(source);
    decisions.set(decisionKey(phone), 'mask');
    decisions.set(decisionKey(name), 'generalize');
    expect(render()).toBe(first);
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
    const edits = diffEdits(base, 'contact 010-****-****');
    expect(edits).toEqual([
      { start: 12, end: 16, replacement: '****' },
      { start: 17, end: 21, replacement: '****' },
    ]);
    let rendered = '';
    let cursor = 0;
    for (const edit of edits) {
      rendered += base.slice(cursor, edit.start) + edit.replacement;
      cursor = edit.end;
    }
    rendered += base.slice(cursor);
    expect(rendered).toBe('contact 010-****-****');
  });

  it('여러 문장에 흩어진 변경과 길이 변화도 원문 좌표를 보존한다', () => {
    const before = 'A alpha, B beta, C gamma.';
    const after = 'A [one], B [two], C gamma.';
    const edits = diffEdits(before, after);
    let rendered = '';
    let cursor = 0;
    for (const edit of edits) {
      rendered += before.slice(cursor, edit.start) + edit.replacement;
      cursor = edit.end;
    }
    rendered += before.slice(cursor);
    const unchangedSuffix = before.indexOf('C gamma.');
    expect(edits.every((edit) => edit.end <= unchangedSuffix)).toBe(true);
    expect(rendered).toBe(after);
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

  it('여러 항목이 바뀌어도 각 항목은 자기 교체 구간에만 매칭된다', () => {
    const many = [
      { start: 4, end: 8, replacement: 'A' },
      { start: 12, end: 20, replacement: 'B' },
    ];
    expect(mapRange(4, 8, many)).toEqual({ start: 4, end: 5 });
    expect(mapRange(12, 20, many)).toEqual({ start: 9, end: 10 });
  });
});

describe('applyChoices', () => {
  it('기존 호출부도 renderPlan과 같은 결과를 준다', () => {
    const items = found.map((detection) => ({ detection, choice: 'mask' as const }));
    expect(applyChoices(base, items, new ReplacementMap())).toBe('contact 010-****-****');
  });
});
