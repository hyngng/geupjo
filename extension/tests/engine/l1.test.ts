import { describe, expect, it } from 'vitest';
import { detectSync, judge } from '../../src/engine';
import { luhn } from '../../src/engine/l1/card';
import { applyChoices, ReplacementMap } from '../../src/engine/transform';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';

const opts = { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set<string>() };
const types = (text: string) => detectSync(text, opts).map((d) => d.type);

// 설계 문서 12장 평가셋 형식: 잡아야 하는 문장 / 잡으면 안 되는 문장을 항목마다 20개씩 채울 것
describe('전화번호', () => {
  it.each([
    '제 번호는 010-1234-5678이에요',
    '연락처 01012345678',
    '010 1234 5678로 문자 주세요',
    '사무실 02-123-4567',
  ])('탐지: %s', (s) => expect(types(s)).toContain('phone'));

  it.each([
    '주문번호 0101234567890',          // 앞뒤가 숫자에 붙음
    '1588-1234로 문의',                // 대표번호
    '12월 1일까지 과제 제출',
  ])('탐지 안 함: %s', (s) => expect(types(s)).not.toContain('phone'));
});

describe('주민등록번호', () => {
  it('유효한 날짜면 탐지', () => expect(types('주민번호 030512-3123456')).toContain('rrn'));
  it('날짜가 아니면 제외', () => expect(types('번호 031332-3123456')).not.toContain('rrn'));
});

describe('카드번호', () => {
  it('Luhn 검증', () => {
    expect(luhn('4111 1111 1111 1111')).toBe(true);
    expect(luhn('4111 1111 1111 1112')).toBe(false);
  });
  it('Luhn 통과하면 탐지', () => expect(types('카드 4111-1111-1111-1111')).toContain('card'));
  it('Luhn 실패하면 제외', () => expect(types('카드 4111-1111-1111-1112')).not.toContain('card'));
});

describe('이메일', () => {
  it('탐지', () => expect(types('메일은 hong@gmail.com')).toContain('email'));
});

describe('판정과 치환', () => {
  it('문맥이 있으면 팝업 대상', () => {
    const [d] = detectSync('연락처 010-1234-5678', opts);
    expect(d).toBeDefined();
    expect(judge(d!, 'normal')).toBe('popup');
  });

  it('마스킹은 뒤쪽부터 적용되어 위치가 어긋나지 않음', () => {
    const text = '010-1234-5678, hong@gmail.com';
    const found = detectSync(text, opts);
    const out = applyChoices(text, found.map((d) => ({ detection: d, choice: 'mask' as const })), new ReplacementMap());
    expect(out).toBe('010-****-****, h***@gmail.com');
  });

  it('예외 목록은 제외', () => {
    const d = detectSync('hong@gmail.com', { ...opts, exceptions: ['hong@gmail.com'] });
    expect(d).toHaveLength(0);
  });
});
