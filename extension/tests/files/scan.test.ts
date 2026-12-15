import { describe, expect, it } from 'vitest';
import { scanText, type TextScanOptions } from '../../src/files/scan';
import { ALL_PII_TYPES, type Settings } from '../../src/shared/types';

function options(patch: Partial<TextScanOptions> = {}): TextScanOptions {
  const enabledTypes = Object.fromEntries(
    ALL_PII_TYPES.map((type) => [type, true]),
  ) as Settings['enabledTypes'];
  return {
    enabledTypes,
    exceptions: [],
    alertLevel: 'normal',
    blocklisted: false,
    ...patch,
  };
}

describe('파일 텍스트 탐지', () => {
  it('전화번호를 찾고 알림 대상으로 판정한다', () => {
    const result = scanText('연락처 010-1234-5678', options());
    expect(result.detections).toHaveLength(1);
    expect(result.detections[0]?.type).toBe('phone');
    expect(result.detections[0]?.verdict).toBe('protect');
    expect(result.counts).toMatchObject({ total: 1, visible: 1, visibleByType: { phone: 1 } });
  });

  it('라벨과 값이 다른 줄에 있어도 전체 문맥으로 계좌번호를 찾는다', () => {
    const result = scanText('계좌번호\n110-123-456789', options());
    expect(result.detections.some((d) => d.type === 'account')).toBe(true);
  });

  it('줄바꿈 뒤의 주민등록번호도 찾는다', () => {
    const result = scanText('주민번호\n030512-3123456', options());
    expect(result.detections.some((d) => d.type === 'rrn')).toBe(true);
  });

  it('개인정보가 없으면 결과가 비어 있다', () => {
    const result = scanText('오늘 날씨 어때?', options());
    expect(result.detections).toEqual([]);
    expect(result.counts).toEqual({ total: 0, visible: 0, byType: {}, visibleByType: {} });
  });

  it('꺼진 유형은 결과에서 뺀다', () => {
    const enabledTypes = { ...options().enabledTypes, phone: false };
    const result = scanText('연락처 010-1234-5678', options({ enabledTypes }));
    expect(result.detections).toEqual([]);
  });

  it('예외 목록에 있는 값은 결과에서 뺀다', () => {
    const result = scanText('연락처 010-1234-5678', options({ exceptions: ['010-1234-5678'] }));
    expect(result.detections).toEqual([]);
  });

  it('점수가 낮은 탐지는 total에만 남고 visible에서 빠진다', () => {
    const result = scanText('hong@example.com 010-1234-5678', options());
    expect(result.counts.total).toBe(2);
    expect(result.counts.visible).toBe(1);
    expect(result.counts.byType.email).toBe(1);
    expect(result.counts.visibleByType.phone).toBe(1);
    expect(result.detections.find((d) => d.type === 'email')?.verdict).toBe('ignore');
  });

  it('상한을 넘으면 앞부분만 검사하고 truncated를 남긴다', () => {
    const result = scanText('계좌번호\n110-123-456789', options({ maxChars: 5 }));
    expect(result.truncated).toBe(true);
    expect(result.textLength).toBe(5);
    expect(result.detections).toEqual([]);
  });

  it('빈 텍스트는 빈 결과', () => {
    const result = scanText('   \n\t', options());
    expect(result.detections).toEqual([]);
    expect(result.counts.total).toBe(0);
  });
});
