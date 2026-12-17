import { describe, expect, it } from 'vitest';
import { detectSync } from '../../src/engine';
import { validateWritePlan } from '../../src/adapters/editor-write';
import { applyChoices, decisionKey, diffEdits, mapRange, planTransitionEdits, renderPlan, type Choice } from '../../src/engine/transform';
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

  it('이메일은 개별 마스킹과 일괄 일반화 대체 경로에서 모두 실제 치환된다', () => {
    const text = '메일 hong@gmail.com';
    const email = detectSync(text, opts).find((detection) => detection.type === 'email')!;
    const expected = '메일 h***@gmail.com';
    expect(renderPlan(text, [email], new Map([[decisionKey(email), 'mask']])).text).toBe(expected);
    expect(renderPlan(text, [email], new Map([[decisionKey(email), 'generalize']])).text).toBe(expected);
    expect(renderPlan(text, [email], new Map()).text).toBe(text);
  });

  it('L2 문맥 탐지는 일반화 결과를 만든다', () => {
    const name: Detection = { type: 'name', level: 'L2', start: 0, end: 4, text: '가짜이름', score: 0.9, reason: '가짜 문맥 결과' };
    expect(renderPlan(name.text, [name], new Map([[decisionKey(name), 'generalize']])).text).toBe('가***');
  });

  it('이름과 생년월일은 일반화 시 각각 첫 글자 보존·숫자 마스킹하고 주소는 유형명으로 바꾼다', () => {
    const cases: Array<[Detection['type'], string, string]> = [
      ['name', '가상 인물', '가* **'],
      ['address', '가상로 10', '주소'],
      ['birthdate', '2000년 1월 2일', '****년 *월 *일'],
    ];
    for (const [type, text, label] of cases) {
      const detection: Detection = { type, level: 'L2', start: 0, end: text.length, text, score: 0.9, reason: '가짜 NER 결과' };
      expect(renderPlan(text, [detection], new Map([[decisionKey(detection), 'generalize']])).text).toBe(label);
    }
  });

  it('L2 개인정보별 마스킹 형식을 보존하고 회사·학교 일반화는 한국어 항목명으로 바꾼다', () => {
    const cases: Array<[Detection['type'], string, 'mask' | 'generalize', string]> = [
      ['name', '가상 인물', 'mask', '가* **'],
      ['birthdate', '2000년 1월 2일', 'mask', '****년 *월 *일'],
      ['address', '예시로 10', 'mask', '******'],
      ['company', '예시 회사', 'generalize', '회사'],
      ['school', '예시 학교', 'generalize', '학교'],
    ];
    for (const [type, text, choice, expected] of cases) {
      const detection: Detection = { type, level: 'L2', start: 0, end: text.length, text, score: 0.9, reason: '가짜 L2 결과' };
      expect(renderPlan(text, [detection], new Map([[decisionKey(detection), choice]])).text).toBe(expected);
    }
  });

  it('송장번호는 마스킹·일반화 선택과 무관하게 항상 마스킹으로 적용한다', () => {
    const text = '운송장 123456789012';
    const invoice: Detection = {
      type: 'invoice', level: 'L2', start: 4, end: 16, text: '123456789012', score: 0.9, reason: '가짜 송장 결과',
    };
    const expected = '운송장 ********9012';
    expect(renderPlan(text, [invoice], new Map([[decisionKey(invoice), 'mask']])).text).toBe(expected);
    expect(renderPlan(text, [invoice], new Map([[decisionKey(invoice), 'generalize']])).text).toBe(expected);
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
    expect(render()).toBe('연락처 010-1234-5678, 담당자 가***');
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

describe('planTransitionEdits', () => {
  it('일반화→원문 복원에서 공백을 공유하는 범위를 유효한 쓰기 계획으로 만든다', () => {
    const baseText = 'name: 가상인물; birth: 2000년 1월 2일; address: 예시로 10';
    const nameStart = baseText.indexOf('가상인물');
    const dateStart = baseText.indexOf('2000년 1월 2일');
    const addressStart = baseText.indexOf('예시로 10');
    const detections: Detection[] = [
      { type: 'name', level: 'L2', start: nameStart, end: nameStart + '가상인물'.length, text: '가상인물', score: 0.9, reason: 'synthetic name' },
      { type: 'birthdate', level: 'L2', start: dateStart, end: dateStart + '2000년 1월 2일'.length, text: '2000년 1월 2일', score: 0.9, reason: 'synthetic date' },
      { type: 'address', level: 'L2', start: addressStart, end: addressStart + '예시로 10'.length, text: '예시로 10', score: 0.9, reason: 'synthetic address' },
    ];
    const decisions = new Map(detections.map((detection) => [decisionKey(detection), 'generalize' as const]));
    const sourcePlan = renderPlan(baseText, detections, decisions);
    const targetPlan = renderPlan(baseText, detections, new Map());
    const edits = planTransitionEdits(baseText, sourcePlan.text, targetPlan.text, sourcePlan.edits, targetPlan.edits);

    expect(edits).not.toBeNull();
    expect(edits!.every((edit) => edit.start < edit.end)).toBe(true);
    expect(validateWritePlan(sourcePlan.text, targetPlan.text, edits!)).toBe(true);
  });

  it('여러 항목을 한 번에 되돌릴 때 문자 diff와 무관하게 탐지 범위별 쓰기를 만든다', () => {
    const filler = 'synthetic note '.repeat(80);
    const baseText = `name: 가상인물; date: 2000년 1월 2일; ${filler}address: 예시로 10`;
    const nameStart = baseText.indexOf('가상인물');
    const dateStart = baseText.indexOf('2000년 1월 2일');
    const addressStart = baseText.indexOf('예시로 10');
    const detections: Detection[] = [
      { type: 'name', level: 'L2', start: nameStart, end: nameStart + 4, text: '가상인물', score: 0.9, reason: 'synthetic name' },
      { type: 'birthdate', level: 'L2', start: dateStart, end: dateStart + '2000년 1월 2일'.length, text: '2000년 1월 2일', score: 0.9, reason: 'synthetic date' },
      { type: 'address', level: 'L2', start: addressStart, end: addressStart + '예시로 10'.length, text: '예시로 10', score: 0.9, reason: 'synthetic address' },
    ];
    const generalized = renderPlan(baseText, detections,
      new Map(detections.map((detection) => [decisionKey(detection), 'generalize' as const])));
    const masked = renderPlan(baseText, detections,
      new Map(detections.map((detection) => [decisionKey(detection), 'mask' as const])));
    const edits = planTransitionEdits(baseText, generalized.text, masked.text, generalized.edits, masked.edits);

    expect(edits).not.toBeNull();
    expect(edits).toHaveLength(1); // 이름·생년월일은 일반화와 마스킹 결과가 같아 주소 범위만 바뀐다.
    expect(validateWritePlan(generalized.text, masked.text, edits!)).toBe(true);
  });

  it('문자 diff 탐색 상한을 넘는 복원도 탐지 범위 쓰기로 처리한다', () => {
    const value = `가${'나'.repeat(599)}`;
    const baseText = `value: ${value}`;
    const start = baseText.indexOf(value);
    const detection: Detection = {
      type: 'name', level: 'L2', start, end: start + value.length,
      text: value, score: 0.9, reason: 'synthetic long value',
    };
    const generalized = renderPlan(baseText, [detection], new Map([[decisionKey(detection), 'generalize']]));
    const original = renderPlan(baseText, [detection], new Map());
    const edits = planTransitionEdits(baseText, generalized.text, original.text, generalized.edits, original.edits);

    expect(diffEdits(generalized.text, original.text)).toEqual([]);
    expect(edits).toHaveLength(1);
    expect(validateWritePlan(generalized.text, original.text, edits!)).toBe(true);
  });

  it('source plan이 현재 텍스트와 맞지 않으면 쓰기 계획을 거부한다', () => {
    expect(planTransitionEdits(base, 'stale', base, [], [])).toBeNull();
  });
});

describe('applyChoices', () => {
  it('기존 호출부도 renderPlan과 같은 결과를 준다', () => {
    const items = found.map((detection) => ({ detection, choice: 'mask' as const }));
    expect(applyChoices(base, items)).toBe('contact 010-****-****');
  });
});
