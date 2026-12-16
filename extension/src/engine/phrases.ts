// 사용자 지정 제외 문구 목록. 허용 목록(화이트리스트, 저장 키 `exceptions`)에 있으면 탐지를 건너뛴다.
// 엔진 규칙대로 DOM·chrome.* 를 쓰지 않는다.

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
