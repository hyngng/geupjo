// 사용자 지정 문구 목록
// - 허용 목록(화이트리스트, 저장 키 `exceptions`): 탐지돼도 항상 무시할 문구
// - 차단 목록(블랙리스트, 저장 키 `blockedPhrases`): 탐지기가 놓쳐도 항상 개인정보로 잡을 문구
// 엔진 규칙대로 DOM·chrome.* 를 쓰지 않는다.

import type { Detection } from '../shared/types';

/** 비교용 정규화: 앞뒤 공백 제거, 연속 공백 하나로, 영문 소문자 */
export function normalizePhrase(raw: string): string {
  return raw.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 목록에 넣을 수 있는 문구면 정규화한 값을, 아니면 null (빈 문자열·한 글자·너무 긴 문구) */
export function cleanPhrase(raw: string): string | null {
  const value = normalizePhrase(raw);
  if (value.length < 2 || value.length > 100) return null;
  return value;
}

/** 허용 목록에 있는 문구인지 (탐지된 글자 전체가 목록 문구와 같을 때) */
export function isAllowedPhrase(text: string, allowed: readonly string[]): boolean {
  if (!allowed.length) return false;
  const value = normalizePhrase(text);
  return allowed.some((p) => normalizePhrase(p) === value);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 차단 목록 문구가 글에 나온 곳을 모두 찾는다. 대소문자·공백 개수 차이는 무시한다. */
export function detectBlockedPhrases(text: string, phrases: readonly string[]): Detection[] {
  const out: Detection[] = [];
  for (const raw of phrases) {
    const phrase = cleanPhrase(raw);
    if (!phrase) continue;
    const pattern = new RegExp(phrase.split(' ').map(escape).join('\\s+'), 'giu');
    for (const m of text.matchAll(pattern)) {
      const start = m.index ?? 0;
      out.push({
        type: 'custom',
        level: 'L1',
        start,
        end: start + m[0].length,
        text: m[0],
        score: 1,
        reason: '사용자가 지정한 차단 문구',
      });
    }
  }
  return out;
}
