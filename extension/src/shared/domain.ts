// 설정 화면에서 받는 도메인을 호스트명으로 정규화한다.
// 포트·경로·쿼리는 지원 사이트 목록(location.hostname)과 맞지 않으므로 받지 않는다.

const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

/** 호스트명이면 그대로, URL이면 hostname만 남긴다. 잘못된 입력은 null. */
export function normalizeDomain(raw: string): string | null {
  let value = raw.trim().toLowerCase();
  if (!value) return null;

  if (value.includes('://')) {
    try {
      value = new URL(value).hostname;
    } catch {
      return null;
    }
  }
  value = value.replace(/^\*\./, '').replace(/\.$/, '');
  if (value.includes('/') || value.includes(':')) return null;
  return HOSTNAME.test(value) ? value : null;
}

export function isDomainAllowlisted(hostname: string, allowlist: string[]): boolean {
  return allowlist.includes(hostname.toLowerCase());
}
