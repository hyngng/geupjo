// 설정 화면 (확장 아이콘을 누르면 열리는 팝업 하나에 모두)
// 항목은 팀원 설정 페이지(feature/editor-auto-discovery 의 options)와 같다:
//   사용 · 탐지 항목 · 알림과 기본 동작 · 도메인(허용·차단) · 정보 · 기본값으로 되돌리기
// 바꾸는 즉시 chrome.storage.local 에 저장 → 열려 있는 탭(content)이 storage 변경을 듣고 바로 반영한다.
// 실제 개인정보·입력 원문은 설정에 저장하지 않는다.

import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, getSettings, resetSettings, saveSettings } from '@/src/shared/storage';
import { AI_TYPES, PII_LABEL, RULE_TYPES } from '@/src/shared/labels';
import { normalizeDomain } from '@/src/shared/domain';
import { SUPPORTED_SITES } from '@/src/shared/sites';
import type { PiiType, Settings } from '@/src/shared/types';

const ALERT_OPTIONS: { value: Settings['alertLevel']; label: string }[] = [
  { value: 'low', label: '낮음 — 확실한 것만 알림' },
  { value: 'normal', label: '보통' },
  { value: 'high', label: '높음 — 애매한 것도 알림' },
];

const ACTION_OPTIONS: { value: Settings['defaultAction']; label: string }[] = [
  { value: 'mask', label: '마스킹 (기본)' },
  { value: 'generalize', label: '일반화' },
];

function Switch({ checked, onChange, label, note }: { checked: boolean; onChange: (v: boolean) => void; label: string; note?: string }) {
  return (
    <label className="sw-row">
      <span>{label}{note && <small>{note}</small>}</span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label}
        className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
        <span className="knob" />
      </button>
    </label>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

function DomainList({ title, hint, values, onAdd, onRemove }: {
  title: string; hint: string; values: string[]; onAdd: (d: string) => void; onRemove: (d: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const add = () => {
    const domain = normalizeDomain(draft);
    if (!domain) { setError('호스트명만 넣어 주세요. 예: example.com'); return; }
    if (values.includes(domain)) { setError('이미 등록되어 있습니다.'); return; }
    onAdd(domain); setDraft(''); setError('');
  };
  return (
    <div className="domain">
      <strong>{title}</strong>
      <p className="hint">{hint}</p>
      <ul className="words">
        {values.length === 0 && <li className="empty">등록된 도메인 없음</li>}
        {values.map((d) => (
          <li key={d}>{d}<button type="button" aria-label={`${d} 삭제`} onClick={() => onRemove(d)}>×</button></li>
        ))}
      </ul>
      <form className="add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="example.com" aria-label={`${title} 도메인`} />
        <button type="submit" disabled={!draft.trim()}>추가</button>
      </form>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

export default function App() {
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => { void getSettings().then((st) => { setS(st); setReady(true); }); }, []);

  const update = (patch: Partial<Settings>) => {
    setS((prev) => ({ ...prev, ...patch }));
    void saveSettings(patch);
  };
  const setType = (t: PiiType, v: boolean) => update({ enabledTypes: { ...s.enabledTypes, [t]: v } });
  // 한 도메인은 허용·차단 중 한쪽에만 둔다
  const setDomains = (key: 'domainAllowlist' | 'domainBlocklist', next: string[]) => {
    const other = key === 'domainAllowlist' ? 'domainBlocklist' : 'domainAllowlist';
    update({ [key]: next, [other]: s[other].filter((d) => !next.includes(d)) } as Partial<Settings>);
  };
  const reset = async () => { setS(await resetSettings()); setConfirmReset(false); };

  if (!ready) return <main className="app"><p className="hint">설정을 불러오는 중입니다…</p></main>;

  return (
    <main className="app">
      <header className="top">
        <h1>개인정보 지킴이</h1>
        <p className="hint">설정은 이 브라우저에만 저장되며, 입력한 글자는 기기 밖으로 나가지 않습니다.</p>
      </header>

      <Section title="사용">
        <Switch label="보호 켜기" checked={s.enabled} onChange={(v) => update({ enabled: v })}
          note="끄면 모든 입력을 검사하지 않고 전송을 막지 않습니다." />
      </Section>

      <div className={s.enabled ? '' : 'off'}>
        <Section title="탐지 항목" hint="선택한 종류만 찾아서 알립니다.">
          <p className="sub">형식으로 찾기</p>
          <div className="grid">
            {RULE_TYPES.map((t) => <Switch key={t} label={PII_LABEL[t]} checked={s.enabledTypes[t]} onChange={(v) => setType(t, v)} />)}
          </div>
          <p className="sub">AI 모델로 찾기</p>
          <div className="grid">
            {AI_TYPES.map((t) => <Switch key={t} label={PII_LABEL[t]} checked={s.enabledTypes[t]} onChange={(v) => setType(t, v)} />)}
          </div>
        </Section>

        <Section title="알림과 기본 동작">
          <label className="field">알림 강도
            <select value={s.alertLevel} onChange={(e) => update({ alertLevel: e.target.value as Settings['alertLevel'] })}>
              {ALERT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label className="field">기본 처리
            <select value={s.defaultAction} onChange={(e) => update({ defaultAction: e.target.value as Settings['defaultAction'] })}>
              {ACTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <p className="hint">확인 창이 뜰 때 미리 선택되어 있는 값입니다. 그대로 전송도 그때 선택할 수 있습니다.</p>
        </Section>

        <Section title="도메인" hint="허용 목록의 사이트는 검사하지 않고, 차단 목록의 사이트는 더 엄격하게 알립니다.">
          <DomainList title="허용 목록" hint="검사를 건너뛸 도메인" values={s.domainAllowlist}
            onAdd={(d) => setDomains('domainAllowlist', [...s.domainAllowlist, d])}
            onRemove={(d) => setDomains('domainAllowlist', s.domainAllowlist.filter((x) => x !== d))} />
          <DomainList title="차단 목록" hint="모든 탐지를 알림으로 보여 줄 도메인" values={s.domainBlocklist}
            onAdd={(d) => setDomains('domainBlocklist', [...s.domainBlocklist, d])}
            onRemove={(d) => setDomains('domainBlocklist', s.domainBlocklist.filter((x) => x !== d))} />
        </Section>
      </div>

      <Section title="정보">
        <p className="hint">지원 사이트: {SUPPORTED_SITES.map((p) => new URL(p.replace('/*', '/')).hostname).join(', ')}</p>
        <p className="hint">권한: 저장소(storage), 모델 실행(offscreen), 위 사이트 3곳. 서버나 원격 모델은 없습니다.</p>
      </Section>

      {/* 팝업에서는 window.confirm 대신 두 번 눌러 확인 */}
      <button type="button" className={`reset ${confirmReset ? 'confirm' : ''}`}
        onClick={() => (confirmReset ? void reset() : setConfirmReset(true))} onBlur={() => setConfirmReset(false)}>
        {confirmReset ? '한 번 더 누르면 기본값으로 되돌려요' : '기본값으로 되돌리기'}
      </button>

      <footer>🔒 실제 개인정보는 설정에 저장하지 않습니다. 입력 중 임시로 만든 탐지 결과는 탭을 닫으면 사라집니다.</footer>
    </main>
  );
}
