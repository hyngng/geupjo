import type { SiteAdapter } from './types';

export function findAdapter(url = new URL(location.href)): SiteAdapter | null {
  const matches = (candidate: URL) => candidate.protocol === 'http:' || candidate.protocol === 'https:';
  return matches(url) ? { matches } : null;
}
