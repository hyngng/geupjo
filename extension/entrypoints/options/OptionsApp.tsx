import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import { normalizeDomain } from '../../src/shared/domain';
import { addPhrase, getPhraseLists, removePhrase, type PhraseLists } from '../../src/shared/storage';
import { type PiiType, type Settings } from '../../src/shared/types';
import { useSettings } from '../../src/ui/useSettings';
import { useStats } from '../../src/ui/useStats';
import { dayKey, summarize } from '../../src/shared/stats';
import { positionSelectionPill } from '../../src/ui/segmentedControl';
import '../../src/ui/style.css';

const LABEL: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일', custom: '사용자 문구',
};
const GROUPS: { title: string; types: PiiType[] }[] = [
  { title: '형식으로 감지할 수 있는 정보', types: ['rrn', 'passport', 'card', 'account', 'phone', 'email', 'vehicle', 'apiKey'] },
  { title: '문맥 기반으로 감지할 수 있는 정보', types: ['name', 'address', 'company', 'school', 'invoice', 'birthdate'] },
];
const TABS = [
  { id: 'general', label: '일반' }, { id: 'sites', label: '사이트' }, { id: 'alerts', label: '알림' },
  { id: 'privacy', label: '개인 정보' }, { id: 'info', label: '정보' },
] as const;
type Tab = typeof TABS[number]['id'];
type Mode = 'skip' | 'review';
type Rule = { kind: 'domain' | 'phrase'; value: string; mode: Mode };

function useTheme(theme: Settings['theme'] | undefined) {
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' || theme === undefined ? media.matches ? 'dark' : 'light' : theme; };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function PillSelect<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const group = ref.current;
    const pill = group?.querySelector<HTMLElement>('.segmented-control-pill');
    if (!group || !pill) return;
    const place = () => {
      const selected = group.querySelector<HTMLElement>('button[aria-pressed="true"]');
      positionSelectionPill(group, pill, selected);
    };
    if (group.dataset.ready !== 'true') {
      pill.style.transition = 'none'; place(); group.dataset.ready = 'true';
      requestAnimationFrame(() => pill.style.removeProperty('transition'));
    } else place();
    const observer = new ResizeObserver(place); observer.observe(group);
    return () => observer.disconnect();
  }, [value, options.length]);
  return <div ref={ref} className="segmented-control" role="group" aria-label={label}>
    <span className="segmented-control-pill" aria-hidden="true" />
    {options.map((item) => <button type="button" key={item.value} aria-pressed={value === item.value}
      className={value === item.value ? 'is-selected' : ''} onClick={() => onChange(item.value)}>{item.label}</button>)}
  </div>;
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label}
    className={'switch' + (checked ? ' is-on' : '')} onClick={() => onChange(!checked)}><span className="switch-knob" /></button>;
}

function SettingSection({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children?: ReactNode }) {
  return <section className="section settings-row">
    <div className="section-copy"><h2>{title}</h2>{hint && <p className="hint">{hint}</p>}</div>
    <div className="section-control">{action}{children}</div>
  </section>;
}

function usePhrases() {
  const [lists, setLists] = useState<PhraseLists>({ allow: [], block: [] });
  useEffect(() => {
    const load = () => void getPhraseLists().then(setLists).catch(() => {});
    load();
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && ('exceptions' in changes || 'blockedPhrases' in changes)) load();
    };
    browser.storage.onChanged.addListener(changed);
    return () => browser.storage.onChanged.removeListener(changed);
  }, []);
  return [lists, setLists] as const;
}

function RuleEditor({ rules, onAdd, onToggle, onRemove, placeholder, addLabel, empty }: {
  rules: Rule[]; onAdd: (value: string) => Promise<void>; onToggle: (rule: Rule) => Promise<void>;
  onRemove: (rule: Rule) => Promise<void>; placeholder: string; addLabel: string; empty: string;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const add = async () => {
    if (!draft.trim()) return;
    try { await onAdd(draft); setDraft(''); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : '규칙을 저장하지 못했어요.'); }
  };
  return <div className="unified-rules">
    <div className="domain-form unified-rule-form"><input aria-label={addLabel} placeholder={placeholder} value={draft}
      onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void add(); }
      }} />
      <button type="button" className="rule-add" aria-label={addLabel} disabled={!draft.trim()} onClick={() => void add()}>+</button>
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    {rules.length === 0 ? <p className="note rule-empty">{empty}</p> : <div className="chips">
      {rules.map((rule) => <span className="chip rule-chip" key={`${rule.kind}:${rule.mode}:${rule.value}`}>
        <button type="button" className="rule-entry-toggle" aria-pressed={rule.mode === 'review'}
          aria-label={`${rule.value}, ${rule.mode === 'skip' ? '검사 건너뛰기' : '꼭 확인'}. 눌러서 변경`}
          onClick={() => void onToggle(rule)}><span className="rule-kind">{rule.kind === 'domain' ? '사이트' : '문구'}</span>
          <span>{rule.value}</span><span className="rule-mode-toggle">{rule.mode === 'skip' ? '건너뜀' : '꼭 확인'}</span></button>
        <button type="button" aria-label={`${rule.value} 규칙 삭제`} onClick={() => void onRemove(rule)}>×</button>
      </span>)}
    </div>}
  </div>;
}

function StatsSummary({ period }: { period: Settings['statsPeriod'] }) {
  const { stats, clear } = useStats();
  const summary = stats && period !== 'off' ? summarize(stats, dayKey(), Number(period)) : null;
  const total = summary?.protectedCount ?? 0;
  const lead = summary?.byType[0];
  return <div className="stats-inline">
    <p>{period === 'off' ? '통계 기록을 사용하지 않아요.' : total > 0
      ? `${total}건을 보호했어요${lead ? ` · ${LABEL[lead.type] ?? lead.type}가 가장 많아요` : ''}.`
      : '이 기간에는 기록이 없어요.'}</p>
    {summary && total > 0 && <div className="stats-overview-bar" role="img" aria-label={`보호한 항목 ${total}건`}>
      {summary.total.mask > 0 && <span className="seg seg-mask" style={{ width: `${summary.total.mask / total * 100}%` }} />}
      {summary.total.generalize > 0 && <span className="seg seg-generalize" style={{ width: `${summary.total.generalize / total * 100}%` }} />}
    </div>}
    {summary && total > 0 && <details className="stats-details">
      <summary>자세한 기록</summary>
      <div className="stats-detail-list">
        <strong>종류별</strong>{summary.byType.map((item) => <span key={item.type}>{LABEL[item.type] ?? item.type}<b>{item.mask + item.generalize}</b></span>)}
        <strong>사이트별</strong>{summary.bySite.map((item) => <span key={item.site}>{item.site}<b>{item.mask + item.generalize}</b></span>)}
      </div>
    </details>}
    <button type="button" className="text-button" onClick={() => void clear()}>기록 지우기</button>
  </div>;
}

export default function OptionsApp() {
  const { settings, error, update, reset } = useSettings();
  const [phrases, setPhrases] = usePhrases();
  const [tab, setTab] = useState<Tab>('general');
  const [saved, setSaved] = useState(false);
  useTheme(settings?.theme);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 1400);
    return () => window.clearTimeout(timer);
  }, [saved]);
  const change = async (patch: Partial<Settings>) => { if (await update(patch)) setSaved(true); };
  if (!settings) return <main className="options-loading">설정을 불러오는 중…{error && <p className="error">{error}</p>}</main>;

  const domainRules: Rule[] = [
    ...settings.domainAllowlist.map((value) => ({ kind: 'domain' as const, value, mode: 'skip' as const })),
    ...settings.domainBlocklist.map((value) => ({ kind: 'domain' as const, value, mode: 'review' as const })),
  ];
  const phraseRules: Rule[] = [
    ...phrases.allow.map((value) => ({ kind: 'phrase' as const, value, mode: 'skip' as const })),
    ...phrases.block.map((value) => ({ kind: 'phrase' as const, value, mode: 'review' as const })),
  ];
  const addDomain = async (raw: string) => {
    const value = normalizeDomain(raw);
    if (!value) throw new Error('도메인 주소를 확인해 주세요. 예: mail.example.com');
    const allow = settings.domainAllowlist.filter((item) => item !== value);
    const block = settings.domainBlocklist.filter((item) => item !== value);
    if (settings.domainAllowlist.includes(value) || settings.domainBlocklist.includes(value)) throw new Error('이미 등록된 사이트예요.');
    await change({ domainAllowlist: [...allow, value] });
  };
  const addPhraseRule = async (raw: string) => setPhrases(await addPhrase('allow', raw));
  const toggleRule = async (rule: Rule) => {
    if (rule.kind === 'domain') {
      const allow = settings.domainAllowlist.filter((item) => item !== rule.value);
      const block = settings.domainBlocklist.filter((item) => item !== rule.value);
      await change(rule.mode === 'skip'
        ? { domainAllowlist: allow, domainBlocklist: [...block, rule.value] }
        : { domainBlocklist: block, domainAllowlist: [...allow, rule.value] });
    } else setPhrases(await addPhrase(rule.mode === 'skip' ? 'block' : 'allow', rule.value));
  };
  const removeRule = async (rule: Rule) => {
    if (rule.kind === 'domain') await change(rule.mode === 'skip'
      ? { domainAllowlist: settings.domainAllowlist.filter((item) => item !== rule.value) }
      : { domainBlocklist: settings.domainBlocklist.filter((item) => item !== rule.value) });
    else setPhrases(await removePhrase(rule.mode === 'skip' ? 'allow' : 'block', rule.value));
  };
  const alertOptions = [{ value: 'low', label: '약함' }, { value: 'normal', label: '보통' }, { value: 'high', label: '강함' }] as const;
  const actionOptions = [{ value: 'mask', label: '마스킹' }, { value: 'generalize', label: '일반화' }] as const;
  const themeOptions = [{ value: 'light', label: '라이트' }, { value: 'dark', label: '다크' }, { value: 'system', label: '시스템' }] as const;
  const statOptions = [{ value: '7', label: '최근 7일' }, { value: '30', label: '최근 30일' }, { value: '90', label: '최근 90일' }, { value: 'off', label: '사용하지 않음' }] as const;

  return <div className="options-shell">
    <aside className="options-sidebar"><div className="options-wordmark">개인 정보 지킴이</div>
      <nav className="options-nav" aria-label="설정 항목">{TABS.map((item) => <button key={item.id} type="button"
        className={tab === item.id ? 'is-active' : ''} aria-current={tab === item.id ? 'page' : undefined}
        onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
    </aside>
    <main className="app options options-content">
      <header className="options-page-heading"><h1>{TABS.find((item) => item.id === tab)?.label}</h1>
      <span className="save-status" aria-live="polite">{saved ? '✓ 저장됨' : ''}</span></header>
      {tab === 'general' && <div className="settings-page">
        <SettingSection title="개인 정보 보호" action={<Switch label="개인 정보 보호" checked={settings.enabled} onChange={(value) => void change({ enabled: value })} />} />
        <SettingSection title="통계 기록" hint="원문 없이 날짜·사이트·종류별 개수만 보관합니다." action={<select aria-label="통계 보관 기간" value={settings.statsPeriod}
          onChange={(event) => void change({ statsPeriod: event.target.value as Settings['statsPeriod'] })}>{statOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}>
          <StatsSummary period={settings.statsPeriod} />
        </SettingSection>
        <SettingSection title="테마" hint="화면에 표시될 UI의 테마를 설정합니다.">
          <PillSelect label="화면 테마" value={settings.theme} options={themeOptions} onChange={(value) => void change({ theme: value })} />
        </SettingSection>
        <SettingSection title="단축키 지정" hint="감지된 개인 정보를 한 번에 처리할 수 있도록 단축키를 지정합니다." action={<button type="button" className="primary"
          onClick={() => void browser.tabs.create({ url: 'edge://extensions/shortcuts' })}>단축키 바꾸기</button>} />
        <SettingSection title="설정 초기화" hint="모든 설정을 기본값으로 되돌립니다." action={<button type="button" className="secondary"
          onClick={() => { if (window.confirm('설정을 기본값으로 되돌릴까요?')) { void reset().then((ok) => { if (ok) setSaved(true); }); } }}>설정 초기화</button>} />
      </div>}
      {tab === 'sites' && <div className="settings-page">
        <SettingSection title="사이트 규칙" hint="도메인과 문구를 하나의 목록에서 관리합니다. 항목을 눌러 동작을 바꿀 수 있어요.">
          <RuleEditor rules={domainRules} onAdd={addDomain} onToggle={toggleRule} onRemove={removeRule}
            placeholder="사이트 도메인 입력" addLabel="사이트 규칙 추가" empty="등록한 사이트 규칙이 없어요." />
        </SettingSection>
        <SettingSection title="문구 규칙" hint="입력한 문구는 검사에서 건너뛰거나 항상 확인하도록 설정할 수 있어요.">
          <RuleEditor rules={phraseRules} onAdd={addPhraseRule} onToggle={toggleRule} onRemove={removeRule}
            placeholder="무시하거나 꼭 확인할 문구" addLabel="문구 규칙 추가" empty="등록한 문구 규칙이 없어요." />
        </SettingSection>
      </div>}
      {tab === 'alerts' && <div className="settings-page">
        <SettingSection title="알림 강도" hint="입력창에 표시할 탐지 범위를 고릅니다.">
          <PillSelect label="알림 강도" value={settings.alertLevel} options={alertOptions} onChange={(value) => void change({ alertLevel: value })} />
          <div className="alert-sample"><span className="alert-sample-caption">미리보기</span><div className="alert-sample-pills">
            {(settings.alertLevel === 'low' ? ['전화번호'] : settings.alertLevel === 'normal' ? ['전화번호', '이름'] : ['전화번호', '이름', '주소']).map((label) => <span className="alert-sample-pill" key={label}>{label}</span>)}
          </div></div>
        </SettingSection>
      </div>}
      {tab === 'privacy' && <div className="settings-page">
        <SettingSection title="기본 처리" hint="처리 방식을 기억하지 않은 종류에 적용합니다.">
          <PillSelect label="기본 처리" value={settings.defaultAction} options={actionOptions}
            onChange={(value) => void change({ defaultAction: value })} />
        </SettingSection>
        <SettingSection title="탐지 항목" hint="알림에서 제외할 종류를 고릅니다.">
          <div className="detection-groups">{GROUPS.map((group) => <div className="detection-group" key={group.title}>
            <strong>{group.title}</strong><div className="type-chips">{group.types.map((type) => <button key={type} type="button"
              className={'type-chip' + (settings.enabledTypes[type] ? ' is-on' : '')} aria-pressed={settings.enabledTypes[type]}
              title={['company', 'school'].includes(type) ? '기기 내 로컬 모델' : undefined}
              onClick={() => void change({ enabledTypes: { ...settings.enabledTypes, [type]: !settings.enabledTypes[type] } })}>{LABEL[type]}</button>)}</div>
          </div>)}</div>
        </SettingSection>
        <SettingSection title="파일 검사" hint="텍스트 문서와 PDF 첨부를 기기 안에서 검사합니다." action={<Switch label="파일 검사" checked={settings.fileScanEnabled} onChange={(value) => void change({ fileScanEnabled: value })} />} />
      </div>}
      {tab === 'info' && <div className="settings-page">
        <SettingSection title="이 기기에서만 처리" hint="입력과 첨부 파일은 브라우저 안에서 검사합니다. 원문은 저장하거나 전송하지 않습니다." />
        <SettingSection title="버전" action={<span>v1.0.0</span>} />
      </div>}
      {error && <p className="error options-error" role="alert">{error}</p>}
    </main>
  </div>;
}
