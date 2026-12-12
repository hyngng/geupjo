// 팝업·설정 페이지가 보호 통계를 읽는 훅.
// 저장소의 stats 가 바뀌면(다른 탭에서 전송) 화면이 바로 따라온다.

import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { clearStats, getStats } from '../shared/storage';
import type { Stats } from '../shared/stats';

type StorageChanges = Record<string, { newValue?: unknown; oldValue?: unknown }>;

export function useStats() {
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void getStats().then((value) => { if (alive) setStats(value); }).catch(() => {});
    };
    const onChange = (changes: StorageChanges, areaName: string) => {
      if (areaName === 'local' && changes.stats) load();
    };
    load();
    browser.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      browser.storage.onChanged.removeListener(onChange);
    };
  }, []);

  const clear = useCallback(async () => {
    await clearStats();
    setStats(await getStats());
  }, []);

  return { stats, clear };
}
