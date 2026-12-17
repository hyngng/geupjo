import { describe, expect, it } from 'vitest';
import { highlightIsCurrent } from '../../entrypoints/content/highlightState';

describe('highlightIsCurrent', () => {
  it('측정한 텍스트와 현재 편집기 텍스트가 같고 요소가 연결되어 있을 때만 강조를 유지한다', () => {
    expect(highlightIsCurrent(true, '연락처 010-1234-5678', '연락처 010-1234-5678')).toBe(true);
    expect(highlightIsCurrent(true, '연락처 010-1234-5678', '')).toBe(false);
    expect(highlightIsCurrent(true, '가상 이름', '가상 이름 추가')).toBe(false);
    expect(highlightIsCurrent(false, '가상 이름', '가상 이름')).toBe(false);
  });
});
