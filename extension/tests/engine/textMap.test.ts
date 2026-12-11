import { describe, expect, it } from 'vitest';
import { alignOffsets } from '../../src/shared/textMap';

// innerText 위치의 구간을 raw(텍스트 노드 이어 붙인 것)에서 꺼내 본다
const pick = (text: string, raw: string, word: string) => {
  const map = alignOffsets(text, raw);
  const s = text.indexOf(word);
  return raw.slice(map[s], map[s + word.length]);
};

describe('innerText ↔ 텍스트 노드 위치 맞추기', () => {
  it('같으면 그대로', () => {
    expect(alignOffsets('abc', 'abc')).toEqual([0, 1, 2, 3]);
  });

  it('문단 사이 줄바꿈(innerText 에만 있음)을 건너뛴다', () => {
    // <p>첫 줄</p><p><br></p><p>김민준 010-1234-5678</p>
    const text = '첫 줄\n\n김민준 010-1234-5678';
    const raw = '첫 줄김민준 010-1234-5678';
    expect(pick(text, raw, '김민준')).toBe('김민준');
    expect(pick(text, raw, '010-1234-5678')).toBe('010-1234-5678');
  });

  it('문단이 많아도 밀리지 않는다', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `${i}번째 줄입니다`);
    const text = lines.join('\n\n') + '\n\n전화 010-9876-5432';
    const raw = lines.join('') + '전화 010-9876-5432';
    expect(pick(text, raw, '010-9876-5432')).toBe('010-9876-5432');
  });

  it('nbsp, 제로폭 문자가 섞여도 맞춘다', () => {
    const text = '이름 홍길동 입니다';
    const raw = '이름\u00a0\u200b홍길동 입니다';
    expect(pick(text, raw, '홍길동')).toBe('홍길동');
  });
});
