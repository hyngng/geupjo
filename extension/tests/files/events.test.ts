import { describe, expect, it, vi } from 'vitest';
import { emitFileScanResult, onFileScanResult } from '../../src/files/events';
import type { FileScanResult } from '../../src/files/types';

const result = (id: string): FileScanResult => ({
  id,
  fileName: 'memo.md',
  kind: 'text',
  status: 'scanned',
  bytes: 10,
  textLength: 10,
  truncated: false,
  nerApplied: false,
  elapsedMs: 1,
  detections: [],
  counts: { total: 0, visible: 0, byType: {}, visibleByType: {} },
});

describe('파일 스캔 결과 이벤트', () => {
  it('구독자에게 결과를 한 번 보낸다', () => {
    const listener = vi.fn();
    const off = onFileScanResult(listener);

    emitFileScanResult(result('a'));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    off();
  });

  it('구독을 해제하면 더 이상 받지 않는다', () => {
    const listener = vi.fn();
    const off = onFileScanResult(listener);
    off();

    emitFileScanResult(result('b'));

    expect(listener).not.toHaveBeenCalled();
  });

  it('리스너 하나가 던져도 다른 리스너는 계속 받는다', () => {
    const bad = vi.fn(() => { throw new Error('boom'); });
    const good = vi.fn();
    const offBad = onFileScanResult(bad);
    const offGood = onFileScanResult(good);

    expect(() => emitFileScanResult(result('c'))).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);

    offBad();
    offGood();
  });
});
