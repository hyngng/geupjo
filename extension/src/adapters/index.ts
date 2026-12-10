import { SUPPORTED_SITES } from '../shared/sites';
import type { SiteAdapter } from './types';

// 지원 호스트는 권한·content script 와 같은 목록(src/shared/sites.ts)에서 가져온다.
const HOSTS = SUPPORTED_SITES.map((pattern) => new URL(pattern.replace(/\*$/, '')).hostname);

const matchesHost = (hostname: string, host: string) => hostname === host || hostname.endsWith(`.${host}`);

export function findAdapter(url = new URL(location.href)): SiteAdapter | null {
  const matches = (u: URL) => HOSTS.some((host) => matchesHost(u.hostname, host));
  return matches(url) ? { matches } : null;
}
