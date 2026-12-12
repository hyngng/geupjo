import { describe, expect, it } from 'vitest';
import { detectSync, type DetectOptions } from '../../src/engine';
import { cleanPhrase, detectBlockedPhrases, isAllowedPhrase } from '../../src/engine/phrases';
import { generalize, mask, ReplacementMap } from '../../src/engine/transform';
import { ALL_PII_TYPES } from '../../src/shared/types';

const enabled = Object.fromEntries(ALL_PII_TYPES.map((t) => [t, true])) as DetectOptions['enabledTypes'];
const opts = (o: Partial<DetectOptions> = {}): DetectOptions => ({
  enabledTypes: enabled, exceptions: [], sessionIgnored: new Set(), ...o,
});

describe('문구 정리', () => {
  it('공백·대소문자를 정리하고 너무 짧거나 긴 문구는 거부', () => {
    expect(cleanPhrase('  Project   Blue ')).toBe('project blue');
    expect(cleanPhrase('a')).toBeNull();
    expect(cleanPhrase('   ')).toBeNull();
    expect(cleanPhrase('가'.repeat(101))).toBeNull();
  });
});

describe('차단 문구 (블랙리스트)', () => {
  it('글에 나온 곳을 모두 찾는다 (대소문자·공백 개수 무시)', () => {
    const t = '이번 project  blue 일정과 PROJECT BLUE 예산';
    const found = detectBlockedPhrases(t, ['Project Blue']);
    expect(found.map((d) => t.slice(d.start, d.end))).toEqual(['project  blue', 'PROJECT BLUE']);
    expect(found.every((d) => d.type === 'custom' && d.score === 1)).toBe(true);
  });

  it('정규식 특수문자도 글자 그대로 찾는다', () => {
    const t = '코드 a.b(c) 와 axb(c)';
    expect(detectBlockedPhrases(t, ['a.b(c)']).map((d) => d.text)).toEqual(['a.b(c)']);
  });

  it('detectSync 결과에 들어가고, 탐지 종류를 꺼도 잡는다', () => {
    const t = '사내 코드명은 블루문입니다';
    const off = { ...enabled, name: false };
    const found = detectSync(t, opts({ blockedPhrases: ['블루문'], enabledTypes: off }));
    expect(found.map((d) => [d.type, d.text])).toEqual([['custom', '블루문']]);
  });

  it('기존 탐지와 겹치면 하나로 합친다', () => {
    const t = '연락처 010-1234-5678';
    const found = detectSync(t, opts({ blockedPhrases: ['010-1234-5678'] }));
    expect(found).toHaveLength(1);
  });

  it('마스킹은 x, 일반화는 [비공개]', () => {
    const [d] = detectBlockedPhrases('블루문 일정', ['블루문']);
    expect(mask(d!, new ReplacementMap())).toBe('xxx');
    expect(generalize(d!, new ReplacementMap())).toBe('[비공개]');
  });
});

describe('허용 문구 (화이트리스트)', () => {
  it('탐지된 글자가 목록 문구와 같으면 무시 (대소문자·공백 무시)', () => {
    expect(isAllowedPhrase(' Test@Example.com ', ['test@example.com'])).toBe(true);
    expect(isAllowedPhrase('test@example.co', ['test@example.com'])).toBe(false);
  });

  it('detectSync 에서 허용 문구는 빠진다', () => {
    const t = '메일은 test@example.com 이고 전화는 010-1234-5678';
    const all = detectSync(t, opts()).map((d) => d.text);
    const allowed = detectSync(t, opts({ exceptions: ['TEST@example.com'] })).map((d) => d.text);
    expect(all).toContain('test@example.com');
    expect(allowed).not.toContain('test@example.com');
    expect(allowed).toContain('010-1234-5678');
  });
});
