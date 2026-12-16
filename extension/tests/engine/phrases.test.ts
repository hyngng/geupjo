import { describe, expect, it } from 'vitest';
import { detectSync, type DetectOptions } from '../../src/engine';
import { cleanPhrase, isAllowedPhrase } from '../../src/engine/phrases';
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

  it('문구 목록은 새로운 탐지를 만들지 않는다', () => {
    expect(detectSync('Project Blue', opts())).toEqual([]);
  });
});
