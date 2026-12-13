// 보호 통계: 전송할 때 처리한 개인정보의 "개수"만 모은다.
// - 원문, 탐지된 실제 값, 대화 내용은 절대 넣지 않는다. (날짜·사이트·종류·처리 방식별 숫자만)
// - 설정에서 '통계 기록'을 켠 경우에만 저장한다. (PRD F-09: 옵트인)
// - 90일이 지난 날짜는 기록할 때마다 지운다.
// 브라우저 API를 쓰지 않는 순수 함수만 두어 단위 테스트로 검증한다. 저장은 storage.ts 가 맡는다.

import { ALL_PII_TYPES, type PiiType } from './types';

export type StatAction = 'mask' | 'generalize' | 'keep';
export const STAT_ACTIONS: StatAction[] = ['mask', 'generalize', 'keep'];

/** 통계에 쌓는 종류. `custom`(차단 문구)은 종류 스위치가 없어 ALL_PII_TYPES 에는 없다. */
export type StatType = PiiType | 'custom';
const STAT_TYPES: readonly StatType[] = [...ALL_PII_TYPES, 'custom'];

export type StatCounts = Partial<Record<StatAction, number>>;
/** 사이트(hostname) → 종류 → 처리 방식별 개수 */
export type DayStats = Record<string, Partial<Record<StatType, StatCounts>>>;

export interface Stats {
  schemaVersion: 1;
  /** 'YYYY-MM-DD'(사용자 기기 시간 기준) → 그날의 개수 */
  days: Record<string, DayStats>;
}

/** 전송 한 번에서 처리한 항목 하나. 값(text)은 담지 않는다. */
export interface StatEntry {
  type: StatType;
  action: StatAction;
}

export const STATS_KEEP_DAYS = 90;
export const MAX_ENTRIES_PER_SEND = 200; // 비정상 메시지로 저장소가 커지지 않게 막는 상한

export function emptyStats(): Stats {
  return { schemaVersion: 1, days: {} };
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 기기 시간 기준 날짜 키 */
export function dayKey(date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 'YYYY-MM-DD' 에 n일을 더한 날짜 키 (n이 음수면 과거) */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + n));
}

/** 메시지로 들어온 값을 믿지 않고 형식이 맞는 항목만 남긴다. */
export function sanitizeEntries(raw: unknown): StatEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: StatEntry[] = [];
  for (const item of raw.slice(0, MAX_ENTRIES_PER_SEND)) {
    if (!item || typeof item !== 'object') continue;
    const { type, action } = item as Record<string, unknown>;
    if (!STAT_TYPES.includes(type as StatType)) continue;
    if (!STAT_ACTIONS.includes(action as StatAction)) continue;
    out.push({ type: type as StatType, action: action as StatAction });
  }
  return out;
}

/** 저장소에서 읽은 값이 깨져 있어도 빈 통계로 시작한다. */
export function normalizeStats(raw: unknown): Stats {
  if (!raw || typeof raw !== 'object') return emptyStats();
  const days = (raw as { days?: unknown }).days;
  if (!days || typeof days !== 'object') return emptyStats();
  return { schemaVersion: 1, days: days as Stats['days'] };
}

/** 하루치 기록에 항목을 더한 새 통계를 돌려준다. (원본은 바꾸지 않는다) */
export function addEntries(stats: Stats, day: string, site: string, entries: StatEntry[]): Stats {
  if (!entries.length || !site) return stats;
  const days = { ...stats.days };
  const dayStats: DayStats = { ...(days[day] ?? {}) };
  const siteStats = { ...(dayStats[site] ?? {}) };
  for (const { type, action } of entries) {
    const counts: StatCounts = { ...(siteStats[type] ?? {}) };
    counts[action] = (counts[action] ?? 0) + 1;
    siteStats[type] = counts;
  }
  dayStats[site] = siteStats;
  days[day] = dayStats;
  return { schemaVersion: 1, days };
}

/** today 를 포함해 keepDays 일보다 오래된 날짜를 지운다. */
export function pruneStats(stats: Stats, today: string, keepDays = STATS_KEEP_DAYS): Stats {
  const oldest = addDays(today, -(keepDays - 1));
  const days: Stats['days'] = {};
  for (const [day, value] of Object.entries(stats.days)) {
    if (day >= oldest && day <= today) days[day] = value; // 'YYYY-MM-DD' 는 문자열 비교로 순서가 맞다
  }
  return { schemaVersion: 1, days };
}

export type ActionTotals = Record<StatAction, number>;
const zero = (): ActionTotals => ({ mask: 0, generalize: 0, keep: 0 });

export interface StatsSummary {
  /** 처리 방식별 합계 */
  total: ActionTotals;
  /** 마스킹 + 일반화 = 보호한 개수 */
  protectedCount: number;
  byType: ({ type: StatType } & ActionTotals)[];
  bySite: ({ site: string } & ActionTotals)[];
  /** 기간 안의 모든 날짜 (기록 없는 날은 0) — 오래된 날부터 */
  byDay: ({ day: string } & ActionTotals)[];
}

const sumOf = (t: ActionTotals) => t.mask + t.generalize + t.keep;

/** 최근 days 일(today 포함)의 합계를 계산한다. */
export function summarize(stats: Stats, today: string, days: number): StatsSummary {
  const total = zero();
  const byType = new Map<StatType, ActionTotals>();
  const bySite = new Map<string, ActionTotals>();
  const byDay: StatsSummary['byDay'] = [];

  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const dayTotals = zero();
    for (const [site, types] of Object.entries(stats.days[day] ?? {})) {
      const siteTotals = bySite.get(site) ?? zero();
      for (const [type, counts] of Object.entries(types ?? {}) as [StatType, StatCounts | undefined][]) {
        const typeTotals = byType.get(type) ?? zero();
        for (const action of STAT_ACTIONS) {
          const n = counts?.[action] ?? 0;
          if (!n) continue;
          total[action] += n;
          dayTotals[action] += n;
          siteTotals[action] += n;
          typeTotals[action] += n;
        }
        byType.set(type, typeTotals);
      }
      bySite.set(site, siteTotals);
    }
    byDay.push({ day, ...dayTotals });
  }

  const sorted = <K extends string, T extends ActionTotals>(entries: [K, T][]) =>
    entries
      .filter(([, t]) => sumOf(t) > 0)
      .sort((a, b) => sumOf(b[1]) - sumOf(a[1]) || a[0].localeCompare(b[0])); // 같으면 이름순

  return {
    total,
    protectedCount: total.mask + total.generalize,
    byType: sorted([...byType.entries()]).map(([type, t]) => ({ type, ...t })),
    bySite: sorted([...bySite.entries()]).map(([site, t]) => ({ site, ...t })),
    byDay,
  };
}
