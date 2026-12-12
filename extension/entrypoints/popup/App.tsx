import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { DetectionCountResponse, Message } from '../../src/shared/messages';
import { Switch } from '../../src/ui/controls';
import { useSettings } from '../../src/ui/useSettings';
import { useStats } from '../../src/ui/useStats';
import { dayKey, summarize } from '../../src/shared/stats';
import '../../src/ui/style.css';

export default function App() {
  const { settings, error, update } = useSettings();
  const [count, setCount] = useState<number | null>(null);
  const { stats } = useStats();

  // 지금 보고 있는 탭의 감지 건수. 지원 사이트가 아니면 건수가 없다.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
        if (tab?.id === undefined) return;
        const res = await browser.tabs.sendMessage(
          tab.id,
          { target: 'content', kind: 'GET_DETECTION_COUNT' } satisfies Message,
        ) as DetectionCountResponse;
        if (alive) setCount(res?.count ?? null);
      } catch {
        if (alive) setCount(null);
      }
    })();
    return () => { alive = false; };
  }, []);

  if (!settings) {
    return <main className="app popup"><p>설정을 불러오는 중입니다…</p>{error && <p className="error">{error}</p>}</main>;
  }

  return (
    <main className="app popup">
      <header className="header">
        <h1>개인정보 지킴이</h1>
        <p>ChatGPT · Gemini · Claude</p>
      </header>

      <div className={'status' + (settings.enabled ? '' : ' is-off')}>
        <span className="status-dot" />
        <span>{settings.enabled ? '보호 켜짐' : '보호 꺼짐'}</span>
        <small>{count === null ? '' : `감지 ${count}개`}</small>
      </div>

      {settings.statsEnabled && stats && (() => {
        const week = summarize(stats, dayKey(), 7);
        return (
          <button type="button" className="popup-stats"
            onClick={() => { void browser.runtime.openOptionsPage(); }}>
            <span>최근 7일 보호</span>
            <strong>{week.protectedCount}개</strong>
            <small>마스킹 {week.total.mask} · 일반화 {week.total.generalize}</small>
          </button>
        );
      })()}

      <div className="popup-actions">
        <Switch
          label="보호 켜기"
          checked={settings.enabled}
          onChange={(checked) => void update({ enabled: checked })}
        />
        <button type="button" className="primary"
          onClick={() => { void browser.runtime.openOptionsPage(); }}>
          설정 열기
        </button>
      </div>

      {error && <p className="error">{error}</p>}
      <p className="footer">입력한 글자는 브라우저 밖으로 나가지 않습니다.</p>
    </main>
  );
}
