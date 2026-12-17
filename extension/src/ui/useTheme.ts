import { useEffect } from 'react';
import type { Settings } from '../shared/types';

/** 팝업·설정 페이지가 같은 방식으로 문서 테마를 맞춘다. */
export function useTheme(theme: Settings['theme'] | undefined) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' || theme === undefined
        ? media.matches ? 'dark' : 'light'
        : theme;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}
