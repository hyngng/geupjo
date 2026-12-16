import { browser } from 'wxt/browser';
// 설계 문서 6장: chrome.storage.local 에만 저장 (sync 사용 금지)
// 입력 원문, 탐지된 실제 값은 여기에 절대 넣지 않는다.

import { ALL_PII_TYPES, type Settings } from './types';
import { cleanPhrase } from '../engine/phrases';
import { emptyStats, normalizeStats, type Stats } from './stats';

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  enabled: true,
  enabledTypes: Object.fromEntries(ALL_PII_TYPES.map((t) => [t, true])) as Settings['enabledTypes'],
  alertLevel: 'normal',
  defaultAction: 'mask',
  domainAllowlist: [],
  idleDelayMs: 400,       // 보류 사항: 측정 후 확정
  // 기록은 사용자가 기간을 선택할 때만 시작한다(동의).
  statsPeriod: 'off',
  theme: 'system',
  fileScanEnabled: true,
};

export async function getSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  const stored = (settings as Partial<Settings> | undefined) ?? {};
  const legacy = stored as Partial<Settings> & { statsEnabled?: boolean; strictMode?: boolean };
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  // Remove the former per-domain review list from legacy settings.
  const oldFields = merged as Settings & {
    domainBlocklist?: unknown; statsEnabled?: unknown; strictMode?: unknown;
  };
  delete oldFields.domainBlocklist;
  delete oldFields.statsEnabled;
  delete oldFields.strictMode;
  // 이전 버전의 유형별 기억은 더 이상 기본 처리에 사용하지 않는다.
  delete (merged as Settings & { typeActions?: unknown }).typeActions;
  // 구버전의 통계 스위치만 있던 설정은 사용자가 켰던 경우에만 기록을 유지한다.
  if (stored.statsPeriod === undefined && legacy.statsEnabled !== undefined) {
    merged.statsPeriod = legacy.statsEnabled ? '7' : 'off';
  }
  return merged;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await browser.storage.local.set({ settings: next });
  return next;
}

// ── 보호 통계 (개수만) ────────────────────────────────────────────
// 쓰기는 background 한 곳에서만 한다(여러 탭이 동시에 쓰면 값이 덮어써지므로).
// 화면(팝업·설정)은 읽기만 한다.

export async function getStats(): Promise<Stats> {
  const { stats } = await browser.storage.local.get('stats');
  return stats ? normalizeStats(stats) : emptyStats();
}

export async function saveStats(stats: Stats): Promise<void> {
  await browser.storage.local.set({ stats });
}

/** 기기에 저장된 보호 통계를 모두 지운다. 설정(기록 기간)은 바꾸지 않는다. */
export async function clearStats(): Promise<void> {
  await browser.storage.local.remove('stats');
}

let legacyBlockedPhraseCleanup: Promise<void> | null = null;

async function cleanLegacyPhraseStorage(): Promise<void> {
  if (!legacyBlockedPhraseCleanup) {
    legacyBlockedPhraseCleanup = browser.storage.local.remove('blockedPhrases').catch(() => { legacyBlockedPhraseCleanup = null; });
  }
  await legacyBlockedPhraseCleanup;
}

export async function getExceptions(): Promise<string[]> {
  await cleanLegacyPhraseStorage();
  const { exceptions } = await browser.storage.local.get('exceptions');
  return (exceptions as string[] | undefined) ?? [];
}

// ── 문구 제외 목록 ──────────────────────────────────────────────
export const MAX_PHRASES = 200;

/** 제외 문구를 목록에 넣는다. 잘못된 문구면 Error (메시지는 화면에 그대로 보여 줄 수 있게 한국어) */
export async function addPhrase(raw: string): Promise<string[]> {
  const phrase = cleanPhrase(raw);
  if (!phrase) throw new Error('두 글자 이상, 100자 이하로 입력해 주세요.');
  const allow = await getExceptions();
  if (allow.includes(phrase)) return allow;
  if (allow.length >= MAX_PHRASES) throw new Error(`문구는 ${MAX_PHRASES}개까지 넣을 수 있습니다.`);
  const next = [...allow, phrase];
  await browser.storage.local.set({ exceptions: next });
  return next;
}

export async function removePhrase(phrase: string): Promise<string[]> {
  const allow = (await getExceptions()).filter((item) => item !== phrase);
  await browser.storage.local.set({ exceptions: allow });
  return allow;
}
