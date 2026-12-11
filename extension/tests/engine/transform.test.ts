import { describe, expect, it } from 'vitest';
import type { Detection, PiiType } from '../../src/shared/types';
import { applyChoices, previewChoices, ReplacementMap, type Choice } from '../../src/engine/transform';

const TEXT = '김민준이랑 박서연이 010-1234-5678로 연락';
function det(type: PiiType, text: string, level: Detection['level'] = 'L2'): Detection {
  const start = TEXT.indexOf(text);
  return { type, level, start, end: start + text.length, text, score: 0.9, reason: '' };
}
const DETS = [det('name', '김민준'), det('name', '박서연'), det('phone', '010-1234-5678', 'L1')];
const items = (cs: Choice[]) => DETS.map((d, i) => ({ detection: d, choice: cs[i]! }));

describe('확인 창 미리보기', () => {
  it('항목마다 바뀔 모습을 보여 준다', () => {
    expect(previewChoices(items(['mask', 'mask', 'mask']), new ReplacementMap()))
      .toEqual(['김**', '박**', '010-****-****']);
    expect(previewChoices(items(['mask', 'keep', 'generalize']), new ReplacementMap()))
      .toEqual(['김**', null, '[전화번호]']);
  });

  it('미리보기는 실제 번호를 소모하지 않는다', () => {
    const map = new ReplacementMap();
    previewChoices(items(['generalize', 'generalize', 'mask']), map);
    previewChoices(items(['generalize', 'generalize', 'mask']), map);
    expect(applyChoices(TEXT, items(['generalize', 'generalize', 'mask']), map)).toBe('[이름1]이랑 [이름2]이 010-****-****로 연락');
  });

  it('미리보기와 실제 적용 결과가 같다', () => {
    const map = new ReplacementMap();
    const cs: Choice[] = ['keep', 'mask', 'generalize'];
    const pv = previewChoices(items(cs), map);
    expect(applyChoices(TEXT, items(cs), map)).toBe(`김민준이랑 ${pv[1]}이 ${pv[2]}로 연락`);
  });

  it('번호는 글에 나온 순서대로 (앞 이름이 [이름1])', () => {
    const reversed = [...items(['generalize', 'generalize', 'mask'])].reverse();
    expect(applyChoices(TEXT, reversed, new ReplacementMap())).toBe('[이름1]이랑 [이름2]이 010-****-****로 연락');
  });
});

describe('이름: 마스킹과 일반화를 다르게', () => {
  const name = (text: string): Detection => ({ type: 'name', level: 'L2', start: 0, end: text.length, text, score: 0.9, reason: '' });
  it.each([
    ['홍길동', '홍**'],
    ['김수', '김*'],
    ['남궁민수', '남***'],
    ['John Smith', 'J*** *****'],
  ])('마스킹은 성만 남김: %s → %s', (text, want) => {
    expect(previewChoices([{ detection: name(text), choice: 'mask' }], new ReplacementMap())).toEqual([want]);
  });

  it('일반화는 [이름N] (같은 사람은 같은 번호)', () => {
    const map = new ReplacementMap();
    const t = '홍길동 그리고 홍길동';
    const ds = [{ ...name('홍길동') }, { ...name('홍길동'), start: 8, end: 11 }];
    expect(applyChoices(t, ds.map((d) => ({ detection: d, choice: 'generalize' as Choice })), map)).toBe('[이름1] 그리고 [이름1]');
  });
});
