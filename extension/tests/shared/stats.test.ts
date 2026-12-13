import { describe, expect, it } from 'vitest';
import {
  addDays,
  addEntries,
  dayKey,
  emptyStats,
  normalizeStats,
  pruneStats,
  sanitizeEntries,
  summarize,
} from '../../src/shared/stats';

describe('날짜 키', () => {
  it('기기 시간 기준 YYYY-MM-DD 를 만든다', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('월·연도 경계를 넘어 더하고 뺀다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-12-12', -89)).toBe('2026-09-14');
  });
});

describe('addEntries', () => {
  it('날짜·사이트·종류·처리 방식별로 개수만 더한다', () => {
    let s = emptyStats();
    s = addEntries(s, '2026-12-12', 'chatgpt.com', [
      { type: 'phone', action: 'mask' },
      { type: 'phone', action: 'mask' },
      { type: 'email', action: 'generalize' },
    ]);
    s = addEntries(s, '2026-12-12', 'chatgpt.com', [{ type: 'phone', action: 'keep' }]);
    expect(s.days['2026-12-12']).toEqual({
      'chatgpt.com': { phone: { mask: 2, keep: 1 }, email: { generalize: 1 } },
    });
  });

  it('원본 통계를 바꾸지 않는다', () => {
    const before = emptyStats();
    addEntries(before, '2026-12-12', 'claude.ai', [{ type: 'rrn', action: 'mask' }]);
    expect(before.days).toEqual({});
  });

  it('값(text)은 저장 형식에 아예 없다', () => {
    const s = addEntries(emptyStats(), '2026-12-12', 'claude.ai', [{ type: 'phone', action: 'mask' }]);
    expect(JSON.stringify(s)).not.toMatch(/010|text/);
  });
});

describe('sanitizeEntries', () => {
  it('형식이 맞는 항목만 남기고 text 같은 다른 필드는 버린다', () => {
    const out = sanitizeEntries([
      { type: 'phone', action: 'mask', text: '010-0000-0000' },
      { type: 'nope', action: 'mask' },
      { type: 'email', action: 'delete' },
      null,
      'phone',
    ]);
    expect(out).toEqual([{ type: 'phone', action: 'mask' }]);
  });
  it('배열이 아니면 빈 목록', () => {
    expect(sanitizeEntries({ type: 'phone' })).toEqual([]);
  });
  it('사용자 차단 문구(custom)도 종류로 받는다', () => {
    expect(sanitizeEntries([{ type: 'custom', action: 'mask' }]))
      .toEqual([{ type: 'custom', action: 'mask' }]);
  });
  it('한 번에 200개까지만 받는다', () => {
    const many = Array.from({ length: 500 }, () => ({ type: 'phone', action: 'mask' }));
    expect(sanitizeEntries(many)).toHaveLength(200);
  });
});

describe('pruneStats', () => {
  it('오늘 포함 90일보다 오래된 날짜와 미래 날짜를 지운다', () => {
    const s = normalizeStats({
      days: { '2026-09-13': {}, '2026-09-14': {}, '2026-12-12': {}, '2026-12-13': {} },
    });
    expect(Object.keys(pruneStats(s, '2026-12-12').days).sort()).toEqual(['2026-09-14', '2026-12-12']);
  });
});

describe('normalizeStats', () => {
  it('깨진 값이면 빈 통계', () => {
    expect(normalizeStats(undefined)).toEqual(emptyStats());
    expect(normalizeStats('x')).toEqual(emptyStats());
    expect(normalizeStats({ days: 3 })).toEqual(emptyStats());
  });
});

describe('summarize', () => {
  let s = emptyStats();
  s = addEntries(s, '2026-12-12', 'chatgpt.com', [
    { type: 'phone', action: 'mask' }, { type: 'phone', action: 'mask' }, { type: 'email', action: 'keep' },
  ]);
  s = addEntries(s, '2026-12-10', 'claude.ai', [{ type: 'name', action: 'generalize' }]);
  s = addEntries(s, '2026-11-01', 'claude.ai', [{ type: 'rrn', action: 'mask' }]); // 7일 밖

  it('기간 안의 합계·종류별·사이트별을 많은 순으로 낸다', () => {
    const sum = summarize(s, '2026-12-12', 7);
    expect(sum.total).toEqual({ mask: 2, generalize: 1, keep: 1 });
    expect(sum.protectedCount).toBe(3);
    expect(sum.byType.map((t) => t.type)).toEqual(['phone', 'email', 'name']);
    expect(sum.bySite).toEqual([
      { site: 'chatgpt.com', mask: 2, generalize: 0, keep: 1 },
      { site: 'claude.ai', mask: 0, generalize: 1, keep: 0 },
    ]);
  });

  it('기록 없는 날도 0으로 채워 날짜 순으로 돌려준다', () => {
    const sum = summarize(s, '2026-12-12', 7);
    expect(sum.byDay).toHaveLength(7);
    expect(sum.byDay[0]?.day).toBe('2026-12-06');
    expect(sum.byDay[6]).toEqual({ day: '2026-12-12', mask: 2, generalize: 0, keep: 1 });
    expect(sum.byDay[4]).toEqual({ day: '2026-12-10', mask: 0, generalize: 1, keep: 0 });
  });

  it('기간을 넓히면 오래된 기록도 들어온다', () => {
    expect(summarize(s, '2026-12-12', 90).total.mask).toBe(3);
  });
});
