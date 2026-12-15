// 팝업·설정 페이지가 같은 설정 상태를 쓰도록 묶은 훅.
// 저장소 변경을 구독하므로 한 화면에서 바꾸면 다른 화면에도 바로 반영된다.

import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { getSettings, resetSettings, saveSettings } from '../shared/storage';
import type { Settings } from '../shared/types';

type StorageChanges = Record<string, { newValue?: unknown; oldValue?: unknown }>;

export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const load = () => {
      void getSettings()
        .then((value) => { if (alive) setSettings(value); })
        .catch(() => { if (alive) setError('설정을 불러오지 못했습니다.'); });
    };
    const onChange = (changes: StorageChanges, areaName: string) => {
      if (areaName === 'local' && changes.settings) load();
    };

    load();
    browser.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      browser.storage.onChanged.removeListener(onChange);
    };
  }, []);

  const update = useCallback(async (patch: Partial<Settings>) => {
    try {
      setSettings(await saveSettings(patch));
      setError('');
      return true;
    } catch {
      setError('설정을 저장하지 못했습니다.');
      return false;
    }
  }, []);

  const reset = useCallback(async () => {
    try {
      setSettings(await resetSettings());
      setError('');
      return true;
    } catch {
      setError('설정을 되돌리지 못했습니다.');
      return false;
    }
  }, []);

  return { settings, error, update, reset };
}
