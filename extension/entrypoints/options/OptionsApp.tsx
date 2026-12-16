import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { browser } from 'wxt/browser';
import { normalizeDomain } from '../../src/shared/domain';
import { addPhrase, clearStats, getExceptions, getStats, removePhrase, saveStats } from '../../src/shared/storage';
import { type Detection, type PiiType, type Settings } from '../../src/shared/types';
import { useSettings } from '../../src/ui/useSettings';
import { useStats } from '../../src/ui/useStats';
import { addDays, dayKey, pruneStats, summarize, type StatType } from '../../src/shared/stats';
import { createPillControl, positionSelectionPill, setPillControlValue } from '../../src/ui/segmentedControl';
import { DetectionTypeIcon } from '../../src/ui/DetectionTypeIcon';
import { AddButton, SwitchControl } from '../../src/ui/controls';
import { APP_ICON, FontAwesomeIcon } from '../../src/ui/icons';
import { replacementFor } from '../../src/engine/transform';
import '../../src/ui/style.css';

const LABEL: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};
const statLabel = (type: StatType) => type === 'custom' ? '기타' : LABEL[type];
const GROUPS: { title: string; types: PiiType[] }[] = [
  { title: '형식으로 감지할 수 있는 정보', types: ['rrn', 'passport', 'card', 'account', 'phone', 'email', 'vehicle', 'apiKey'] },
  { title: '문맥 기반으로 감지할 수 있는 정보', types: ['name', 'address', 'company', 'school', 'invoice', 'birthdate'] },
];
const FORMAT_TYPES = new Set<PiiType>(GROUPS[0]!.types);
const TABS = [
  { id: 'general', label: '일반' }, { id: 'sites', label: '사이트' },
  { id: 'detection', label: '탐지' }, { id: 'info', label: '정보' },
] as const;
type Tab = typeof TABS[number]['id'];
type Rule = { kind: 'domain' | 'phrase'; value: string };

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
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    const control = createPillControl(options, value, label, (next) => onChangeRef.current(next));
    host.replaceChildren(control);
    const resize = new ResizeObserver(() => setPillControlValue(control, control.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.dataset.choice ?? 'mixed'));
    resize.observe(control);
    return () => { resize.disconnect(); control.remove(); };
  }, []);
  useLayoutEffect(() => {
    const control = ref.current?.firstElementChild as HTMLElement | null;
    if (control) setPillControlValue(control, value);
  }, [value]);
  return <div ref={ref} className="pill-control-host" />;
}

function SettingSection({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children?: ReactNode }) {
  return <section className="section settings-row">
    <div className="section-copy"><h2>{title}</h2>{hint && <p className="hint">{hint}</p>}</div>
    <div className="section-control">{action}{children}</div>
  </section>;
}

function usePhrases() {
  const [phrases, setPhrases] = useState<string[]>([]);
  useEffect(() => {
    const load = () => void getExceptions().then(setPhrases).catch(() => {});
    load();
    const changed = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && 'exceptions' in changes) load();
    };
    browser.storage.onChanged.addListener(changed);
    return () => browser.storage.onChanged.removeListener(changed);
  }, []);
  return [phrases, setPhrases] as const;
}

function SiteFavicon({ domain }: { domain: string }) {
  const [failed, setFailed] = useState(false);
  const favicon = new URL('chrome://favicon2/');
  favicon.searchParams.set('size', '32');
  favicon.searchParams.set('scale_factor', '1x');
  favicon.searchParams.set('page_url', `https://${domain}/`);
  return <span className="site-rule-favicon" aria-hidden="true">
    {failed ? <FontAwesomeIcon icon={APP_ICON.globe} />
      : <img src={favicon.toString()} alt="" onError={() => setFailed(true)} />}
  </span>;
}

function RollingMessage({ text }: { text: string }) {
  const lastText = useRef(text);
  const [roll, setRoll] = useState({ from: text, to: text, active: false });
  useEffect(() => {
    if (lastText.current === text) return;
    const from = lastText.current;
    lastText.current = text;
    setRoll({ from, to: text, active: false });
    const frame = requestAnimationFrame(() => setRoll((current) => ({ ...current, active: true })));
    const timer = window.setTimeout(() => setRoll({ from: text, to: text, active: false }), 300);
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer); };
  }, [text]);
  return <span className={`rule-message-roll${roll.active ? ' go' : ''}`}>
    <span className="before" aria-hidden="true">{roll.from}</span>
    <span className="after">{roll.to}</span>
  </span>;
}

function RuleEditor({ rules, onAdd, onRemove, placeholder, addLabel, empty, siteList = false, tagList = false }: {
  rules: Rule[]; onAdd: (value: string) => Promise<void>;
  onRemove: (rule: Rule) => Promise<void>; placeholder: string; addLabel: string; empty: string; siteList?: boolean; tagList?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!siteList || !error) return;
    const timer = window.setTimeout(() => setError(''), 2000);
    return () => window.clearTimeout(timer);
  }, [error, siteList]);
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
      <AddButton label={addLabel} disabled={!draft.trim()} onClick={() => void add()} />
    </div>
    {error && !(siteList && rules.length === 0) && <p className="error" role="alert">{error}</p>}
    {siteList ? <div className={`site-rule-list${rules.length === 0 ? ' is-empty' : ''}`} role="list" aria-label="등록된 사이트">
      {rules.length === 0 ? <p className={`site-rule-empty${error ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
        <RollingMessage text={error || empty} />
      </p> : rules.map((rule) => <div className="site-rule-pill" role="listitem" key={`${rule.kind}:${rule.value}`}>
        <SiteFavicon domain={rule.value} />
        <span className="site-rule-domain" title={rule.value}>{rule.value}</span>
        <button type="button" className="rule-remove" aria-label={`${rule.value} 규칙 삭제`} onClick={() => void onRemove(rule)}>
          <FontAwesomeIcon icon={APP_ICON.remove} aria-hidden="true" />
        </button>
      </div>)}
    </div> : tagList ? <div className="phrase-rule-list" role="list" aria-label="문구 화이트리스트">
      {rules.length === 0 ? <p className="phrase-rule-empty">{empty}</p> : rules.map((rule) => <span className="phrase-rule-tag" role="listitem" key={`${rule.kind}:${rule.value}`}>
        <span title={rule.value}>{rule.value}</span>
        <button type="button" className="rule-remove" aria-label={`${rule.value} 문구 삭제`} onClick={() => void onRemove(rule)}>
          <FontAwesomeIcon icon={APP_ICON.remove} aria-hidden="true" />
        </button>
      </span>)}
    </div> : rules.length === 0 ? <p className="note rule-empty">{empty}</p> : <div className="rules-table-wrap">
      <table className="rules-table"><thead><tr><th scope="col">종류</th><th scope="col">항목</th><th scope="col" aria-label="삭제" /></tr></thead>
        <tbody>{rules.map((rule) => <tr key={`${rule.kind}:${rule.value}`}>
          <td>{rule.kind === 'domain' ? '사이트' : '문구'}</td><td className="rule-value">{rule.value}</td>
          <td><button type="button" className="rule-remove" aria-label={`${rule.value} 규칙 삭제`} onClick={() => void onRemove(rule)}>
            <FontAwesomeIcon icon={APP_ICON.remove} aria-hidden="true" />
          </button></td>
        </tr>)}</tbody>
      </table>
    </div>}
  </div>;
}

function StatsSummary({ period, onClear }: { period: Settings['statsPeriod']; onClear: () => void }) {
  const { stats } = useStats();
  const chartRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const chart = chartRef.current;
    const section = chart?.closest('.section-control');
    if (!chart || !section) return;
    let observedControl: Element | null = null;
    let resize: ResizeObserver;
    const syncWidth = () => {
      const control = section.querySelector('.segmented-control');
      if (!control) return;
      chart.style.width = `${control.getBoundingClientRect().width}px`;
      if (control !== observedControl) {
        if (observedControl) resize.unobserve(observedControl);
        observedControl = control;
        resize.observe(control);
      }
    };
    resize = new ResizeObserver(syncWidth);
    const mutations = new MutationObserver(syncWidth);
    mutations.observe(section, { childList: true, subtree: true });
    window.addEventListener('resize', syncWidth);
    syncWidth();
    return () => { mutations.disconnect(); resize.disconnect(); window.removeEventListener('resize', syncWidth); };
  }, []);
  const rangeDays = period === 'off' ? 7 : Number(period);
  const summary = period !== 'off' && stats ? summarize(stats, dayKey(), rangeDays) : null;
  const total = summary ? summary.total.mask + summary.total.generalize + summary.total.keep : 0;
  const lead = summary?.byType[0];
  const graph = stats ? summarize(stats, dayKey(), rangeDays) : null;
  const points = graph?.byDay ?? Array.from({ length: rangeDays }, (_, index) => ({
    day: addDays(dayKey(), index - rangeDays + 1), mask: 0, generalize: 0, keep: 0,
  }));
  const groupCount = period === '30' ? 4 : period === '90' ? 3 : 7;
  const grouped = Array.from({ length: groupCount }, (_, index) => {
    const start = Math.floor(index * points.length / groupCount);
    const end = Math.floor((index + 1) * points.length / groupCount);
    const days = points.slice(start, end);
    const count = days.reduce((sum, item) => sum + item.mask + item.generalize + item.keep, 0);
    const lastDay = days.at(-1)?.day ?? '';
    return {
      label: period === '30' ? `${index + 1}주` : period === '90' ? `${index + 1}달`
        : new Date(`${lastDay}T00:00:00`).toLocaleDateString('ko-KR', { weekday: 'short' }),
      day: lastDay,
      count,
    };
  });
  const max = Math.max(1, ...grouped.map((item) => item.count));
  const chartTotal = grouped.reduce((sum, item) => sum + item.count, 0);
  return <div className="stats-inline">
    <p className="stats-summary-line">{period === 'off' ? '통계 기록을 사용하지 않아요.' : total > 0
      ? <>{period === '7' ? '이번 주' : `최근 ${period}일`} {total}번 확인했어요{lead && <>, <DetectionTypeIcon type={lead.type} />{statLabel(lead.type)}가 가장 많아요</>}</>
      : `최근 ${period}일 기록이 없어요.`}</p>
    <div ref={chartRef} className={`stats-week-chart${chartTotal === 0 ? ' is-empty' : ''}${period === 'off' ? ' is-off' : ''}`} style={{ '--bar-count': groupCount } as CSSProperties}
      role="group" aria-label={`${period === 'off' ? '기록 꺼짐, ' : chartTotal === 0 ? '기록 없음, ' : ''}${period === '30' ? '최근 30일 주별' : period === '90' ? '최근 90일 월별' : '최근 7일 날짜별'} 기록`}>
      {grouped.map((point, index) => <div key={point.day || point.label} className="stats-chart-point" tabIndex={chartTotal > 0 ? 0 : -1}
        aria-label={chartTotal > 0 ? `${point.label}, ${point.count}번` : undefined}
        title={chartTotal > 0 ? `${point.label}, ${point.count}번` : undefined}>
        <span className={`stats-chart-bar${index === grouped.length - 1 ? ' is-today' : ''}`} style={{ '--bar-height': `${Math.max(4, point.count / max * 56)}px`, '--bar-index': index } as CSSProperties} />
        <small>{point.label}</small>
      </div>)}
    </div>
    {stats && Object.keys(stats.days).length > 0 && <div className="stats-clear-row">
      <button type="button" className="secondary" onClick={onClear}>기록 모두 삭제</button>
    </div>}
  </div>;
}

const SAMPLE_ITEMS: { type: PiiType; text: string; alertLevel: Settings['alertLevel'] }[] = [
  { type: 'rrn', text: '000000-0000000', alertLevel: 'low' },
  { type: 'card', text: '0000-0000-0000-0000', alertLevel: 'low' },
  { type: 'account', text: '000-000-000000', alertLevel: 'normal' },
  { type: 'phone', text: '010-0000-0000', alertLevel: 'low' },
  { type: 'email', text: 'demo@example.test', alertLevel: 'low' },
  { type: 'passport', text: 'M00000000', alertLevel: 'normal' },
  { type: 'vehicle', text: '00가 0000', alertLevel: 'normal' },
  { type: 'apiKey', text: 'sk-demo-only', alertLevel: 'high' },
  { type: 'name', text: '가상인물', alertLevel: 'normal' },
  { type: 'address', text: '예시로 12', alertLevel: 'high' },
  { type: 'company', text: '예시회사', alertLevel: 'high' },
  { type: 'school', text: '예시학교', alertLevel: 'high' },
  { type: 'invoice', text: 'INV-DEMO-01', alertLevel: 'normal' },
  { type: 'birthdate', text: '2001년 2월 3일', alertLevel: 'normal' },
];
const ALERT_RANK: Record<Settings['alertLevel'], number> = { low: 0, normal: 1, high: 2 };

function DetectionRow({ item, settings, onToggle }: {
  item: (typeof SAMPLE_ITEMS)[number]; settings: Settings; onToggle: () => void;
}) {
  const level: Detection['level'] = FORMAT_TYPES.has(item.type) ? 'L1' : 'L2';
  const detection: Detection = { type: item.type, level, start: 0, end: item.text.length, text: item.text, score: 1, reason: '미리보기' };
  const typeEnabled = settings.enabledTypes[item.type];
  const inAlertRange = ALERT_RANK[item.alertLevel] <= ALERT_RANK[settings.alertLevel];
  const active = settings.enabled && typeEnabled && inAlertRange;
  const result = !settings.enabled ? '보호 꺼짐' : !typeEnabled ? '감지하지 않음' : !inAlertRange
    ? '알림 기준 밖' : replacementFor(detection, settings.defaultAction) ?? item.text;
  return <div className={'detection-setting-row' + (active ? '' : ' is-off') + (!typeEnabled ? ' is-disabled' : '')}>
    <div className="detection-setting-main">
      <div className="detection-setting-title"><DetectionTypeIcon type={item.type} /><strong>{LABEL[item.type]}</strong></div>
      <div className="detection-setting-example" aria-live="polite">
        <span className="detection-source">{item.text}</span><span className="detection-arrow" aria-hidden="true">→</span>
        <span key={`${settings.enabled}:${typeEnabled}:${inAlertRange}:${settings.defaultAction}:${result}`} className="detection-result roll">{result}</span>
      </div>
    </div>
    <SwitchControl label={`${LABEL[item.type]} 감지`} checked={typeEnabled} onChange={onToggle} />
  </div>;
}

export default function OptionsApp() {
  const { settings, error, update } = useSettings();
  const [phrases, setPhrases] = usePhrases();
  const [tab, setTab] = useState<Tab>('general');
  const [saved, setSaved] = useState(false);
  const [actionError, setActionError] = useState('');
  const navRef = useRef<HTMLElement>(null);
  const settingsReady = settings !== null;
  useTheme(settings?.theme);
  useLayoutEffect(() => {
    const nav = navRef.current;
    const pill = nav?.querySelector<HTMLElement>('.options-nav-pill');
    if (!nav || !pill) return;
    const place = () => positionSelectionPill(nav, pill, nav.querySelector<HTMLElement>(`button[data-tab="${tab}"]`));
    if (nav.dataset.ready !== 'true') {
      pill.style.transition = 'none';
      place();
      nav.dataset.ready = 'true';
      requestAnimationFrame(() => pill.style.removeProperty('transition'));
    } else place();
    const observer = new ResizeObserver(place);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [tab, settingsReady]);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), 1400);
    return () => window.clearTimeout(timer);
  }, [saved]);
  const change = async (patch: Partial<Settings>) => {
    setActionError('');
    if (!(await update(patch))) return;
    if (patch.statsPeriod && patch.statsPeriod !== 'off') {
      try {
        const stats = await getStats();
        await saveStats(pruneStats(stats, dayKey(), Number(patch.statsPeriod)));
      } catch {
        setActionError('통계 보관 기간을 적용하지 못했어요.');
        return;
      }
    }
    setSaved(true);
  };
  const clearProtectionStats = async () => {
    if (!window.confirm('기기에 저장된 보호 통계를 모두 삭제할까요?')) return;
    setActionError('');
    try {
      await clearStats();
      setSaved(true);
    } catch {
      setActionError('보호 통계를 삭제하지 못했어요.');
    }
  };
  if (!settings) return <main className="options-loading">설정을 불러오는 중…{error && <p className="error">{error}</p>}</main>;

  const domainRules: Rule[] = settings.domainAllowlist.map((value) => ({ kind: 'domain', value }));
  const phraseRules: Rule[] = phrases.map((value) => ({ kind: 'phrase', value }));
  const addDomain = async (raw: string) => {
    const value = normalizeDomain(raw);
    if (!value) throw new Error('도메인 주소를 확인해 주세요. 예: mail.example.com');
    if (settings.domainAllowlist.includes(value)) throw new Error('이미 등록된 도메인이에요.');
    await change({ domainAllowlist: [...settings.domainAllowlist, value] });
  };
  const addPhraseRule = async (raw: string) => setPhrases(await addPhrase(raw));
  const removeRule = async (rule: Rule) => {
    if (rule.kind === 'domain') await change({ domainAllowlist: settings.domainAllowlist.filter((item) => item !== rule.value) });
    else setPhrases(await removePhrase(rule.value));
  };
  const alertOptions = [{ value: 'low', label: '약함' }, { value: 'normal', label: '보통' }, { value: 'high', label: '강함' }] as const;
  const actionOptions = [{ value: 'mask', label: '마스킹' }, { value: 'generalize', label: '일반화' }] as const;
  const themeOptions = [{ value: 'system', label: '시스템' }, { value: 'light', label: '라이트' }, { value: 'dark', label: '다크' }] as const;
  const statOptions = [{ value: 'off', label: '끔' }, { value: '7', label: '7일' }, { value: '30', label: '30일' }, { value: '90', label: '90일' }] as const;

  return <div className="options-shell">
    <aside className="options-sidebar"><div className="options-wordmark">개인 정보 지킴이</div>
      <nav ref={navRef} className="options-nav" aria-label="설정 항목"><span className="options-nav-pill" aria-hidden="true" />{TABS.map((item) => <button key={item.id} type="button"
        data-tab={item.id}
        className={tab === item.id ? 'is-active' : ''} aria-current={tab === item.id ? 'page' : undefined}
        onClick={() => setTab(item.id)}>{item.label}</button>)}</nav>
    </aside>
    <main className="app options options-content">
      <header className="options-page-heading"><h1>{TABS.find((item) => item.id === tab)?.label}</h1>
      <span className="save-status" aria-live="polite">{saved ? '✓ 저장됨' : ''}</span></header>
      {tab === 'general' && <div className="settings-page">
        <SettingSection title="개인 정보 보호" action={<SwitchControl label="개인 정보 보호" checked={settings.enabled} onChange={(value) => void change({ enabled: value })} />} />
        <SettingSection title="테마" hint="화면에 표시될 UI의 테마를 설정합니다.">
          <PillSelect label="화면 테마" value={settings.theme} options={themeOptions} onChange={(value) => void change({ theme: value })} />
        </SettingSection>
        <SettingSection title="기록 저장" hint="기간을 선택하면 원문 없이 날짜, 사이트, 종류별 개수만 이 기기에 보관합니다. 기본은 기록하지 않습니다." action={<PillSelect label="기록 저장 기간" value={settings.statsPeriod} options={statOptions}
          onChange={(value) => void change({ statsPeriod: value })} />}>
          <StatsSummary period={settings.statsPeriod} onClear={() => void clearProtectionStats()} />
        </SettingSection>
        <SettingSection title="단축키 지정" hint="감지된 개인 정보를 한 번에 처리할 수 있도록 단축키를 지정합니다." action={<button type="button" className="secondary"
          onClick={() => void browser.tabs.create({ url: 'edge://extensions/shortcuts' })}>단축키 바꾸기</button>} />
      </div>}
      {tab === 'sites' && <div className="settings-page">
        <SettingSection title="도메인 화이트리스트" hint="등록한 도메인에서는 개인정보 검사를 건너뜁니다.">
          <RuleEditor siteList rules={domainRules} onAdd={addDomain} onRemove={removeRule}
            placeholder="도메인 입력" addLabel="도메인 화이트리스트 추가" empty="등록한 도메인이 없어요." />
        </SettingSection>
        <SettingSection title="문구 화이트리스트" hint="등록한 문구와 일치하는 탐지는 건너뜁니다.">
          <RuleEditor tagList rules={phraseRules} onAdd={addPhraseRule} onRemove={removeRule}
            placeholder="문구 입력" addLabel="문구 화이트리스트 추가" empty="등록한 문구가 없어요." />
        </SettingSection>
      </div>}
      {tab === 'detection' && <div className="settings-page detection-page">
        <SettingSection title="알림 강도" hint="입력창에 표시할 탐지 범위를 고릅니다.">
          <PillSelect label="알림 강도" value={settings.alertLevel} options={alertOptions} onChange={(value) => void change({ alertLevel: value })} />
        </SettingSection>
        <SettingSection title="기본 처리" hint="탐지한 정보에 적용할 기본 방식입니다.">
          <PillSelect label="기본 처리" value={settings.defaultAction} options={actionOptions}
            onChange={(value) => void change({ defaultAction: value })} />
        </SettingSection>
        <section className="detection-list-section">
          {GROUPS.map((group) => <div className="detection-group" key={group.title}>
            <h2>{group.title}</h2><div className="detection-setting-list">{group.types.map((type) => {
              const item = SAMPLE_ITEMS.find((sample) => sample.type === type)!;
              return <DetectionRow key={type} item={item} settings={settings}
                onToggle={() => void change({ enabledTypes: { ...settings.enabledTypes, [type]: !settings.enabledTypes[type] } })} />;
            })}</div>
          </div>)}
        </section>
        <SettingSection title="파일 검사" hint="텍스트 문서와 PDF 첨부도 기기 안에서 검사합니다." action={<SwitchControl label="파일 검사" checked={settings.fileScanEnabled} onChange={(value) => void change({ fileScanEnabled: value })} />} />
      </div>}
      {tab === 'info' && <div className="settings-page">
        <SettingSection title="이 기기에서만 처리" hint="입력과 첨부 파일은 브라우저 안에서 검사합니다. 원문은 저장하거나 전송하지 않습니다." />
        <SettingSection title="버전" action={<span>v1.0.0</span>} />
      </div>}
      {(error || actionError) && <p className="error options-error" role="alert">{actionError || error}</p>}
    </main>
  </div>;
}
