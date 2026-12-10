import { describe, expect, it } from 'vitest';
import { normalizeDomain } from '../../src/shared/domain';

// 모두 가짜 도메인이다.
describe('normalizeDomain', () => {
  it('호스트명과 URL을 받는다', () => {
    expect(normalizeDomain('example.com')).toBe('example.com');
    expect(normalizeDomain('  Sub.Example.COM  ')).toBe('sub.example.com');
    expect(normalizeDomain('https://example.com/chat?a=1')).toBe('example.com');
    expect(normalizeDomain('*.example.com')).toBe('example.com');
  });

  it('포트·경로·공백·잘못된 문자는 받지 않는다', () => {
    expect(normalizeDomain('example.com:8080')).toBeNull();
    expect(normalizeDomain('example.com/chat')).toBeNull();
    expect(normalizeDomain('two words')).toBeNull();
    expect(normalizeDomain('예.example')).toBeNull();
    expect(normalizeDomain('.example.com')).toBeNull();
    expect(normalizeDomain('')).toBeNull();
    expect(normalizeDomain('https://')).toBeNull();
  });
});
