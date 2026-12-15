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
  domainBlocklist: [],
  strictMode: false,      // 보류 사항: 기본값 미결
  idleDelayMs: 400,       // 보류 사항: 측정 후 확정
  statsPeriod: '7',
  statsEnabled: true,
  theme: 'system',
  fileScanEnabled: true,
};

export async function getSettings(): Promise<Settings> {
  const { settings } = await browser.storage.local.get('settings');
  const stored = (settings as Partial<Settings> | undefined) ?? {};
  const merged = { ...DEFAULT_SETTINGS, ...stored };
  // 이전 버전의 유형별 기억은 더 이상 기본 처리에 사용하지 않는다.
  delete (merged as Settings & { typeActions?: unknown }).typeActions;
  // 구버전의 통계 스위치만 있던 설정도 보존하며, 새 기간 옵션과 동기화한다.
  if (stored.statsPeriod === undefined && stored.statsEnabled === false) merged.statsPeriod = 'off';
  merged.statsEnabled = merged.statsPeriod !== 'off';
  return merged;
}

export async function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  if (patch.statsPeriod !== undefined) next.statsEnabled = patch.statsPeriod !== 'off';
  if (patch.statsEnabled !== undefined && patch.statsPeriod === undefined) {
    next.statsPeriod = patch.statsEnabled ? next.statsPeriod === 'off' ? '7' : next.statsPeriod : 'off';
    next.statsEnabled = patch.statsEnabled;
  }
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

// ── 문구 목록 (화이트·블랙리스트) ─────────────────────────────
// 사용자가 직접 넣은 문구만 이 브라우저(storage.local)에 저장한다. 입력 중 탐지된 값은 자동으로 넣지 않는다.
// 같은 문구는 두 목록에 동시에 있을 수 없다 (넣는 쪽으로 옮겨진다).

export type PhraseListKind = 'allow' | 'block';
const PHRASE_KEY: Record<PhraseListKind, 'exceptions' | 'blockedPhrases'> = { allow: 'exceptions', block: 'blockedPhrases' };
export const MAX_PHRASES = 200;

export interface PhraseLists { allow: string[]; block: string[] }

export async function getBlockedPhrases(): Promise<string[]> {
  const { blockedPhrases } = await browser.storage.local.get('blockedPhrases');
  return (blockedPhrases as string[] | undefined) ?? [];
}

export async function getPhraseLists(): Promise<PhraseLists> {
  const [allow, block] = await Promise.all([getExceptions(), getBlockedPhrases()]);
  return { allow, block };
}

/** 문구를 목록에 넣는다. 잘못된 문구면 Error (메시지는 화면에 그대로 보여 줄 수 있게 한국어) */
export async function addPhrase(kind: PhraseListKind, raw: string): Promise<PhraseLists> {
  const phrase = cleanPhrase(raw);
  if (!phrase) throw new Error('두 글자 이상, 100자 이하로 입력해 주세요.');
  const lists = await getPhraseLists();
  const other: PhraseListKind = kind === 'allow' ? 'block' : 'allow';
  if (!lists[kind].includes(phrase)) {
    if (lists[kind].length >= MAX_PHRASES) throw new Error(`문구는 ${MAX_PHRASES}개까지 넣을 수 있습니다.`);
    lists[kind] = [...lists[kind], phrase];
  }
  lists[other] = lists[other].filter((p) => p !== phrase);
  await browser.storage.local.set({ [PHRASE_KEY[kind]]: lists[kind], [PHRASE_KEY[other]]: lists[other] });
  return lists;
}

export async function removePhrase(kind: PhraseListKind, phrase: string): Promise<PhraseLists> {
  const lists = await getPhraseLists();
  lists[kind] = lists[kind].filter((p) => p !== phrase);
  await browser.storage.local.set({ [PHRASE_KEY[kind]]: lists[kind] });
  return lists;
}

export async function clearPhrases(kind: PhraseListKind): Promise<void> {
  await browser.storage.local.remove(PHRASE_KEY[kind]);
}
