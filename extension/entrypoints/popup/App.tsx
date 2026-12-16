import { useEffect } from 'react';
import { browser } from 'wxt/browser';
import type { Settings } from '../../src/shared/types';
import { dayKey, summarize } from '../../src/shared/stats';
import { useSettings } from '../../src/ui/useSettings';
import { useStats } from '../../src/ui/useStats';
import { SwitchControl } from '../../src/ui/controls';
import { APP_ICON, FontAwesomeIcon } from '../../src/ui/icons';
import '../../src/ui/style.css';

function useTheme(theme: Settings['theme'] | undefined) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' || theme === undefined ? media.matches ? 'dark' : 'light' : theme; };
    apply(); media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

export default function App() {
  const { settings, update } = useSettings();
  const { stats } = useStats();
  useTheme(settings?.theme);
  const period = settings?.statsPeriod ?? '7';
  const summary = stats ? summarize(stats, dayKey(), period === 'off' ? 7 : Number(period)) : null;
  const blocked = summary?.protectedCount ?? 0;

  return <main className="popup-frame">
    <header className="popup-heading">
      <div className="popup-brand"><FontAwesomeIcon icon={APP_ICON.shield} className="shield-mark" aria-hidden="true" /><h1>개인정보 지킴이</h1></div>
      <div className="popup-heading-actions">
        <SwitchControl label="개인 정보 보호" checked={settings?.enabled ?? true} disabled={!settings}
          className="popup-switch" onChange={(enabled) => void update({ enabled })} />
        <button type="button" className="popup-settings-icon" aria-label="모든 설정 열기" title="모든 설정 열기"
          onClick={() => void browser.runtime.openOptionsPage()}><FontAwesomeIcon icon={APP_ICON.settings} aria-hidden="true" /></button>
      </div>
    </header>
    <p className="popup-blocked-count" aria-live="polite">{period === 'off' ? '통계 기록 꺼짐' : <>최근 {period}일 <strong>{blocked}건</strong> 차단함</>}</p>
  </main>;
}
