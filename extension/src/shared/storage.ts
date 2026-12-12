import { browser } from 'wxt/browser';
// 설계 문서 6장: chrome.storage.local 에만 저장 (sync 사용 금지)
// 입력 원문, 탐지된 실제 값은 여기에 절대 넣지 않는다.

import { ALL_PII_TYPES, type Settings } from './types';
import { emptyStats, normalizeStats, type Stats } from './stats';

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  enabled: true,
  enabledTypes: Object.fromEntries(ALL_PII_TYPES.map((t) => [t, true])) as Settings['enabledTypes'],
  alertLevel: 'normal',
  defaultAction: 'mask',
  domainAllowlist: [],
  domainBlocklist: [],
  strictMode: false,      // 보류 사항: 기본값 미결
  idleDelayMs: 400,       // 보류 사항: 측정 후 확정
  statsEnabled: false,    // 옵트인: 사용자가 켜야만 개수를 모은다
};

export async function getSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...((settings as Partial<Settings> | undefined) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await browser.storage.local.set({ settings: next });
  return next;
}

/** UI의 "기본값으로 되돌리기"용. 저장소에서 설정을 지우면 getSettings가 기본값을 돌려준다. */
export async function resetSettings(): Promise<Settings> {
  await browser.storage.local.remove('settings');
  return getSettings();
}

// ── 보호 통계 (개수만) ────────────────────────────────────────────
// 쓰기는 background 한 곳에서만 한다(여러 탭이 동시에 쓰면 값이 덮어써지므로).
// 화면(팝업·설정)은 읽기와 '기록 지우기'만 한다.

export async function getStats(): Promise<Stats> {
  const { stats } = await browser.storage.local.get('stats');
  return stats ? normalizeStats(stats) : emptyStats();
}

export async function saveStats(stats: Stats): Promise<void> {
  await browser.storage.local.set({ stats });
}

export async function clearStats(): Promise<void> {
  await browser.storage.local.remove('stats');
}

export type UserDictionary = { from: string; to: string }[];
export type Exceptions = string[];

export async function getDictionary(): Promise<UserDictionary> {
  const { dictionary } = await browser.storage.local.get('dictionary');
  return (dictionary as UserDictionary | undefined) ?? [];
}

export async function getExceptions(): Promise<Exceptions> {
  const { exceptions } = await browser.storage.local.get('exceptions');
  return (exceptions as Exceptions | undefined) ?? [];
}
