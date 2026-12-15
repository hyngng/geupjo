import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { DetectionCountResponse, Message } from '../../src/shared/messages';
import type { Settings } from '../../src/shared/types';
import { useSettings } from '../../src/ui/useSettings';
import { useStats } from '../../src/ui/useStats';
import { dayKey, summarize } from '../../src/shared/stats';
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
  const { settings, error, update } = useSettings();
  const [count, setCount] = useState<number | null>(null);
  const [host, setHost] = useState('');
  const [reachable, setReachable] = useState(true);
  const { stats } = useStats();
  useTheme(settings?.theme);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (tab?.url) {
          const url = new URL(tab.url);
          if (alive) { setHost(url.hostname); setReachable(url.protocol === 'http:' || url.protocol === 'https:'); }
        } else if (alive) setReachable(false);
        if (tab?.id === undefined) return;
        const response = await browser.tabs.sendMessage(tab.id, { target: 'content', kind: 'GET_DETECTION_COUNT' } satisfies Message) as DetectionCountResponse;
        if (alive) setCount(response?.count ?? 0);
      } catch { if (alive) setCount(null); }
    })();
    return () => { alive = false; };
  }, []);

  if (!settings) return <main className="popup-frame"><p>설정을 불러오는 중…</p>{error && <p className="error">{error}</p>}</main>;
  const state = !settings.enabled ? 'off' : count && count > 0 ? 'detected' : 'safe';
  const title = state === 'detected' ? `개인 정보 ${count}건 감지` : state === 'off' ? '보호 꺼짐' : reachable ? count === null ? '입력창을 열어 주세요' : '이 사이트에서 보호 중' : '이 페이지에서는 보호할 수 없어요';
  const subtitle = state === 'detected' ? '처리 방법은 입력창의 상태 뱃지에서 선택할 수 있어요.' : state === 'off' ? '다시 켜면 입력을 검사합니다.' : reachable ? '입력창을 열면 감지 결과가 표시됩니다.' : '웹페이지에서 사용할 수 있습니다.';
  const summary = settings.statsEnabled && settings.statsPeriod !== 'off' && stats
    ? summarize(stats, dayKey(), Number(settings.statsPeriod)) : null;

  return <main className="popup-frame">
    <section className={`popup-card state-${state}`}>
      <header className="popup-heading">
        <div className="popup-brand"><svg className="shield-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 19 5.6v5.6c0 4.7-2.8 8.1-7 10-4.2-1.9-7-5.3-7-10V5.6L12 2.8Z"/><path d="m9 11.6 2 2 4-4.2"/></svg><h1>개인 정보 지킴이</h1></div>
        <button type="button" role="switch" aria-checked={settings.enabled} aria-label="개인 정보 보호"
          className={'switch popup-switch' + (settings.enabled ? ' is-on' : '')} onClick={() => void update({ enabled: !settings.enabled })}>
          <span className="switch-knob" />
        </button>
      </header>
      <div className="popup-status" aria-live="polite">
        <span className="popup-status-dot" aria-hidden="true" />
        <div className="popup-status-copy"><strong>{title}</strong><span>{subtitle}</span></div>
      </div>
      {host && <div className="popup-site">{host}</div>}
      {summary && summary.protectedCount > 0 && <button type="button" className="popup-stats" onClick={() => void browser.runtime.openOptionsPage()}>
        <span>최근 {settings.statsPeriod}일 동안 보호</span><strong>{summary.protectedCount}건</strong>
      </button>}
    </section>
    <button type="button" className="popup-open-settings" onClick={() => void browser.runtime.openOptionsPage()}>모든 설정 보기 <span aria-hidden="true">↗</span></button>
    {error && <p className="error">{error}</p>}
  </main>;
}
