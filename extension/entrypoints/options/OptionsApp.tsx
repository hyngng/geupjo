import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { normalizeDomain } from '../../src/shared/domain';
import { SUPPORTED_SITES } from '../../src/shared/sites';
import {
  addPhrase, getPhraseLists, removePhrase, type PhraseListKind, type PhraseLists,
} from '../../src/shared/storage';
import { ALL_PII_TYPES, type PiiType, type Settings } from '../../src/shared/types';
import { Section, SelectField, Switch } from '../../src/ui/controls';
import { useSettings } from '../../src/ui/useSettings';
import { StatsSection } from '../../src/ui/StatsView';
import '../../src/ui/style.css';

const LABEL: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호',
  email: '이메일', passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키',
  name: '이름', address: '주소', company: '회사명', school: '학교',
  invoice: '송장번호', birthdate: '생년월일', custom: '차단 문구',
};

const L1_TYPES = ALL_PII_TYPES.filter((t) =>
  ['rrn', 'card', 'account', 'phone', 'email', 'passport', 'vehicle', 'apiKey'].includes(t),
);
const L2_TYPES = ALL_PII_TYPES.filter((t) => !L1_TYPES.includes(t));
const RULE_L2_TYPES: PiiType[] = ['name', 'address', 'invoice', 'birthdate'];
const NER_L2_TYPES: PiiType[] = ['company', 'school'];

const ALERT_OPTIONS: { value: Settings['alertLevel']; label: string }[] = [
  { value: 'low', label: '낮음 — 확실한 것만 알림' },
  { value: 'normal', label: '보통' },
  { value: 'high', label: '높음 — 애매한 것도 알림' },
];

const ACTION_OPTIONS: { value: Settings['defaultAction']; label: string }[] = [
  { value: 'mask', label: '마스킹 (기본)' },
  { value: 'generalize', label: '일반화' },
];

function DomainList({
  title,
  hint,
  values,
  onAdd,
  onRemove,
}: {
  title: string;
  hint: string;
  values: string[];
  onAdd: (domain: string) => void;
  onRemove: (domain: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    const domain = normalizeDomain(draft);
    if (!domain) {
      setError('호스트명만 넣어 주세요. 예: example.com');
      return;
    }
    if (values.includes(domain)) {
      setError('이미 등록되어 있습니다.');
      return;
    }
    onAdd(domain);
    setDraft('');
    setError('');
  };

  return (
    <div>
      <strong>{title}</strong>
      <p className="hint">{hint}</p>
      <div className="chips">
        {values.length === 0 && <span className="note">등록된 도메인 없음</span>}
        {values.map((domain) => (
          <span className="chip" key={domain}>
            {domain}
            <button type="button" aria-label={`${domain} 삭제`} onClick={() => onRemove(domain)}>×</button>
          </span>
        ))}
      </div>
      <div className="domain-form">
        <input
          aria-label={`${title} 도메인`}
          placeholder="example.com"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
        />
        <button type="button" onClick={add}>추가</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** 문구 허용·차단 목록. 도메인 목록과 같은 모양이고, 검증·저장은 storage.ts 가 맡는다 */
function PhraseList({ kind, title, hint, placeholder, values, onChange }: {
  kind: PhraseListKind;
  title: string;
  hint: string;
  placeholder: string;
  values: string[];
  onChange: (next: PhraseLists) => void;
}) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const add = async () => {
    try {
      onChange(await addPhrase(kind, draft));
      setDraft('');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    }
  };

  return (
    <div>
      <strong>{title}</strong>
      <p className="hint">{hint}</p>
      <div className="chips">
        {values.length === 0 && <span className="note">등록된 문구 없음</span>}
        {values.map((phrase) => (
          <span className="chip" key={phrase}>
            {phrase}
            <button type="button" aria-label={`${phrase} 삭제`}
              onClick={() => void removePhrase(kind, phrase).then(onChange)}>×</button>
          </span>
        ))}
      </div>
      <div className="domain-form">
        <input
          aria-label={`${title} 문구`}
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void add(); }}
        />
        <button type="button" onClick={() => void add()}>추가</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** 문구 목록을 읽고, 다른 탭·창에서 바뀌어도 맞춘다 */
function usePhraseLists() {
  const [lists, setLists] = useState<PhraseLists>({ allow: [], block: [] });
  useEffect(() => {
    void getPhraseLists().then(setLists).catch(() => {});
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && ('exceptions' in changes || 'blockedPhrases' in changes)) {
        void getPhraseLists().then(setLists).catch(() => {});
      }
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, []);
  return [lists, setLists] as const;
}

type ShortcutInfo = { name?: string; description?: string; shortcut?: string };

/**
 * 단축키 목록. 키 자체는 Chrome이 관리하므로(확장이 직접 바꿀 수 없음)
 * 여기서는 현재 키를 보여 주고, 바꾸는 화면으로 바로 보내 준다.
 */
function ShortcutSection() {
  const [items, setItems] = useState<ShortcutInfo[] | null>(null);

  useEffect(() => {
    const load = () => {
      void browser.commands.getAll()
        .then((all) => setItems(all.filter((c) => c.name !== '_execute_action' && c.description)))
        .catch(() => setItems([]));
    };
    load();
    // 단축키 화면에서 키를 바꾸고 돌아오면 다시 읽는다.
    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', load);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', load);
    };
  }, []);

  return (
    <Section title="단축키" hint="채팅 입력창에서 누르면 감지된 개인정보를 한 번에 처리합니다.">
      {items === null && <p className="note">불러오는 중…</p>}
      {items?.map((item) => (
        <div className="shortcut-row" key={item.name}>
          <span>{item.description}</span>
          {item.shortcut
            ? <kbd>{item.shortcut}</kbd>
            : <span className="note">지정 안 됨</span>}
        </div>
      ))}
      <div className="actions">
        <button type="button" className="primary"
          onClick={() => { void browser.tabs.create({ url: 'chrome://extensions/shortcuts' }); }}>
          단축키 바꾸기
        </button>
      </div>
      <p className="note">
        Chrome 보안 정책상 키는 Chrome의 단축키 화면에서 바꿉니다. 다른 확장과 키가 겹치면 '지정 안 됨'으로 보일 수 있어요.
      </p>
    </Section>
  );
}

export default function OptionsApp() {
  const { settings, error, update, reset } = useSettings();
  const [phrases, setPhrases] = usePhraseLists();

  if (!settings) {
    return <main className="app options"><p>설정을 불러오는 중입니다…</p>{error && <p className="error">{error}</p>}</main>;
  }

  const setType = (type: PiiType, checked: boolean) => {
    void update({ enabledTypes: { ...settings.enabledTypes, [type]: checked } });
  };

  const setDomains = (key: 'domainAllowlist' | 'domainBlocklist', next: string[]) => {
    const other = key === 'domainAllowlist' ? 'domainBlocklist' : 'domainAllowlist';
    const cleaned = settings[other].filter((d) => !next.includes(d));
    if (key === 'domainAllowlist') void update({ domainAllowlist: next, domainBlocklist: cleaned });
    else void update({ domainBlocklist: next, domainAllowlist: cleaned });
  };

  return (
    <main className="app options">
      <header className="header">
        <h1>개인정보 지킴이 설정</h1>
        <p>설정은 이 브라우저에만 저장되며, 입력한 글자는 기기 밖으로 나가지 않습니다.</p>
      </header>

      <Section title="사용">
        <Switch
          label="보호 켜기"
          checked={settings.enabled}
          onChange={(checked) => void update({ enabled: checked })}
          note="끄면 모든 입력을 검사하지 않고 전송을 막지 않습니다."
        />
      </Section>

      <Section title="탐지 항목" hint="선택한 종류만 찾아서 알립니다.">
        <div className="grid">
          {L1_TYPES.map((type) => (
            <Switch key={type} label={LABEL[type]} checked={settings.enabledTypes[type]}
              onChange={(checked) => setType(type, checked)} />
          ))}
        </div>
        <div className="grid" style={{ marginTop: 12 }}>
          {L2_TYPES.map((type) => RULE_L2_TYPES.includes(type) ? (
            <Switch key={type} label={LABEL[type]} checked={settings.enabledTypes[type]}
              onChange={(checked) => setType(type, checked)} note="규칙 기반 정밀 검사" />
          ) : NER_L2_TYPES.includes(type) ? (
            <Switch key={type} label={LABEL[type]} checked={settings.enabledTypes[type]}
              onChange={(checked) => setType(type, checked)} note="로컬 NER 모델" />
          ) : (
            <Switch key={type} label={LABEL[type]} checked={settings.enabledTypes[type]}
              onChange={(checked) => setType(type, checked)} />
          ))}
        </div>
      </Section>

      <Section title="알림과 기본 동작">
        <div className="grid">
          <SelectField label="알림 강도" value={settings.alertLevel}
            options={ALERT_OPTIONS} onChange={(value) => void update({ alertLevel: value })} />
          <SelectField label="기본 처리" value={settings.defaultAction}
            options={ACTION_OPTIONS} onChange={(value) => void update({ defaultAction: value })} />
        </div>
        <p className="note">확인 창이 뜰 때 미리 선택되어 있는 값입니다. 그대로 전송도 그때 선택할 수 있습니다.</p>
      </Section>

      <ShortcutSection />

      <StatsSection
        enabled={settings.statsEnabled}
        onToggle={(checked) => void update({ statsEnabled: checked })}
        typeLabel={LABEL}
      />

      <Section title="도메인" hint="허용 목록의 사이트는 검사하지 않고, 차단 목록의 사이트는 더 엄격하게 알립니다.">
        <DomainList
          title="허용 목록"
          hint="검사를 건너뛸 도메인"
          values={settings.domainAllowlist}
          onAdd={(domain) => setDomains('domainAllowlist', [...settings.domainAllowlist, domain])}
          onRemove={(domain) => setDomains('domainAllowlist', settings.domainAllowlist.filter((d) => d !== domain))}
        />
        <div style={{ marginTop: 20 }}>
          <DomainList
            title="차단 목록"
            hint="모든 탐지를 알림으로 보여 줄 도메인"
            values={settings.domainBlocklist}
            onAdd={(domain) => setDomains('domainBlocklist', [...settings.domainBlocklist, domain])}
            onRemove={(domain) => setDomains('domainBlocklist', settings.domainBlocklist.filter((d) => d !== domain))}
          />
        </div>
      </Section>

      <Section title="문구" hint="허용 목록의 문구는 탐지돼도 무시하고, 차단 목록의 문구는 항상 개인정보로 잡습니다. 대소문자와 공백 개수는 구분하지 않습니다.">
        <PhraseList
          kind="allow"
          title="허용 목록"
          hint="탐지돼도 무시할 문구 (예: 회사 대표 메일, 공개된 고객센터 번호)"
          placeholder="help@example.com"
          values={phrases.allow}
          onChange={setPhrases}
        />
        <div style={{ marginTop: 20 }}>
          <PhraseList
            kind="block"
            title="차단 목록"
            hint="탐지기가 놓쳐도 항상 잡을 문구 (예: 사내 프로젝트 코드명)"
            placeholder="프로젝트 코드명"
            values={phrases.block}
            onChange={setPhrases}
          />
        </div>
      </Section>

      <Section title="정보">
        <p className="note">지원 사이트: {SUPPORTED_SITES.map((pattern) => new URL(pattern).hostname).join(', ')}</p>
        <p className="note">권한: 설정 저장(`storage`), 로컬 모델 실행(`offscreen`), 위 사이트 3곳. 개인정보 탐지 모델은 확장 안에서 실행되며 서버나 원격 모델은 없습니다.</p>
      </Section>

      {error && <p className="error">{error}</p>}

      <div className="actions">
        <button type="button" className="danger"
          onClick={() => { if (window.confirm('설정을 기본값으로 되돌릴까요?')) void reset(); }}>
          기본값으로 되돌리기
        </button>
      </div>

      <p className="footer">
        실제 민감 정보는 설정에 저장하지 않습니다. 입력 중 임시로 만든 탐지 결과는 탭을 닫으면 사라집니다.
      </p>
    </main>
  );
}
