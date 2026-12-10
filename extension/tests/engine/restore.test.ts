import { describe, expect, it } from 'vitest';
import type { Detection, PiiType } from '../../src/shared/types';
import { applyChoices, ReplacementMap, type Choice } from '../../src/engine/transform';
import { makeRestorer } from '../../src/engine/restore';

function det(text: string, word: string, type: PiiType): Detection {
  const start = text.indexOf(word);
  return { type, level: 'L2', start, end: start + word.length, text: word, score: 0.9, reason: '' };
}

/** 원문을 보낸 것처럼 치환하고, 그 맵으로 되돌리는 함수를 돌려준다 */
function send(text: string, items: [string, PiiType, Choice][]) {
  const map = new ReplacementMap();
  const sent = applyChoices(text, items.map(([w, t, c]) => ({ detection: det(text, w, t), choice: c })), map);
  return { sent, restore: makeRestorer(map.restorable()), map };
}

describe('AI 답변 속 치환어 되돌리기', () => {
  it('[이름1], [학교1] 을 원래 단어로', () => {
    const { sent, restore } = send('저는 가천대학교 김민준입니다', [['가천대학교', 'school', 'mask'], ['김민준', 'name', 'generalize']]);
    expect(sent).toBe('저는 [학교1] [이름1]입니다');
    const r = restore('안녕하세요 [이름1]님! [학교1] 생활은 어떠세요?')!;
    expect(r.text).toBe('안녕하세요 김민준님! 가천대학교 생활은 어떠세요?');
    expect(r.ranges.map(([s, e]) => r.text.slice(s, e))).toEqual(['김민준', '가천대학교']);
  });

  it('AI 가 띄어 쓴 [이름 1] 도 되돌린다', () => {
    const { restore } = send('김민준', [['김민준', 'name', 'generalize']]);
    expect(restore('[이름 1]님 반가워요')!.text).toBe('김민준님 반가워요');
  });

  it('[이름12] 를 [이름1] 로 잘못 읽지 않는다', () => {
    const restore = makeRestorer(new Map([['[이름1]', '김민준'], ['[이름12]', '박서연']]));
    expect(restore('[이름12], [이름1]')!.text).toBe('박서연, 김민준');
  });

  it('마스킹(홍**)도 한 사람뿐이면 되돌린다', () => {
    const { sent, restore } = send('홍길동에게', [['홍길동', 'name', 'mask']]);
    expect(sent).toBe('홍**에게');
    expect(restore('홍**님께 전해 주세요')!.text).toBe('홍길동님께 전해 주세요');
  });

  it('같은 치환어가 여러 사람이면(김** = 김민준, 김정호) 되돌리지 않는다', () => {
    const { restore } = send('김민준 김정호', [['김민준', 'name', 'mask'], ['김정호', 'name', 'mask']]);
    expect(restore('김**님')).toBeNull();
  });

  it('그대로 보낸 것, 일반 글자는 건드리지 않는다', () => {
    const { restore } = send('김민준 010-1234-5678', [['김민준', 'name', 'keep'], ['010-1234-5678', 'phone', 'mask']]);
    expect(restore('김민준 님 안녕하세요')).toBeNull();
    expect(restore('연락처 010-****-**** 로')!.text).toBe('연락처 010-1234-5678 로');
  });

  it('미리보기(clone)는 되돌리기 표에 남지 않는다', () => {
    const map = new ReplacementMap();
    map.clone().record('[이름1]', '김민준');
    expect(map.restorable().size).toBe(0);
  });
});
