import { browser } from 'wxt/browser';
// 설계 문서 6장: chrome.storage.local 에만 저장 (sync 사용 금지)
// 입력 원문, 탐지된 실제 값은 여기에 절대 넣지 않는다.

import { ALL_PII_TYPES, type Settings } from './types';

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
  logConsent: false,      // 감지 이력은 동의 시에만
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

export async function resetSettings(): Promise<Settings> {
  await browser.storage.local.remove('settings');
  return getSettings();
}

export type UserDictionary = { from: string; to: string }[];
export type Exceptions = string[];

export async function getDictionary(): Promise<UserDictionary> {
  const { dictionary } = await browser.storage.local.get('dictionary');
  return (dictionary as UserDictionary | undefined) ?? [];
}

export async function saveExceptions(list: Exceptions): Promise<void> {
  await browser.storage.local.set({ exceptions: list });
}

export async function getExceptions(): Promise<Exceptions> {
  const { exceptions } = await browser.storage.local.get('exceptions');
  return (exceptions as Exceptions | undefined) ?? [];
}