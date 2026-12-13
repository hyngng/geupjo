// 설정 페이지의 '보호 통계' 화면.
// 개수만 보여 준다. 어떤 값이 나갔는지는 저장하지 않으므로 보여 줄 수도 없다.

import { useState } from 'react';
import { dayKey, summarize, type ActionTotals, type StatAction, type StatType } from '../shared/stats';
import { Section, SelectField, Switch } from './controls';
import { useStats } from './useStats';

const ACTION_LABEL: Record<StatAction, string> = { mask: '마스킹', generalize: '일반화', keep: '그대로 보냄' };
const ACTIONS: StatAction[] = ['mask', 'generalize', 'keep'];

type Period = '7' | '30' | '90';
const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: '7', label: '최근 7일' },
  { value: '30', label: '최근 30일' },
  { value: '90', label: '최근 90일' },
];

const total = (t: ActionTotals) => t.mask + t.generalize + t.keep;

/** 한 줄 가로 막대: 처리 방식별로 색을 나눠 쌓는다. */
function StackBar({ totals, max }: { totals: ActionTotals; max: number }) {
  return (
    <div className="stat-bar" aria-hidden="true">
      {ACTIONS.map((action) => totals[action] > 0 && (
        <span key={action} className={`seg seg-${action}`} style={{ width: `${(totals[action] / max) * 100}%` }} />
      ))}
    </div>
  );
}

function Legend() {
  return (
    <div className="stat-legend">
      {ACTIONS.map((action) => (
        <span key={action}><i className={`dot seg-${action}`} />{ACTION_LABEL[action]}</span>
      ))}
    </div>
  );
}

export function StatsSection({
  enabled,
  onToggle,
  typeLabel,
}: {
  enabled: boolean;
  onToggle: (next: boolean) => void;
  typeLabel: Partial<Record<StatType, string>>;
}) {
  const { stats, clear } = useStats();
  const [period, setPeriod] = useState<Period>('7');

  const summary = stats ? summarize(stats, dayKey(), Number(period)) : null;
  const hasData = !!summary && total(summary.total) > 0;
  const typeMax = Math.max(1, ...(summary?.byType.map(total) ?? []));
  const siteMax = Math.max(1, ...(summary?.bySite.map(total) ?? []));
  const dayMax = Math.max(1, ...(summary?.byDay.map(total) ?? []));

  return (
    <Section title="보호 통계" hint="채팅 사이트로 보낼 때 처리한 개인정보 개수를 모아 봅니다.">
      <Switch
        label="통계 기록"
        checked={enabled}
        onChange={onToggle}
        note="원문과 실제 값은 저장하지 않고, 날짜·사이트·종류별 개수만 이 브라우저에 90일간 보관합니다."
      />

      {!enabled && !hasData && <p className="note">통계 기록을 켜면 다음 전송부터 개수가 쌓입니다.</p>}

      {(enabled || hasData) && summary && (
        <>
          <div className="stat-toolbar">
            <SelectField label="기간" value={period} options={PERIOD_OPTIONS} onChange={setPeriod} />
            {!enabled && hasData && <p className="note">기록이 꺼져 있어요. 아래는 예전에 모은 개수입니다.</p>}
          </div>

          <div className="stat-cards">
            <div className="stat-card is-main">
              <small>보호한 개인정보</small>
              <strong>{summary.protectedCount}</strong>
            </div>
            {ACTIONS.map((action) => (
              <div className="stat-card" key={action}>
                <small><i className={`dot seg-${action}`} />{ACTION_LABEL[action]}</small>
                <strong>{summary.total[action]}</strong>
              </div>
            ))}
          </div>

          {!hasData ? (
            <p className="note">이 기간에는 기록이 없어요.</p>
          ) : (
            <>
              <h3 className="stat-title">날짜별</h3>
              <div className={'stat-days' + (summary.byDay.length > 30 ? ' is-dense' : '')}>
                {summary.byDay.map((d) => (
                  <div className="stat-day" key={d.day}
                    title={`${d.day} · ${ACTIONS.map((a) => `${ACTION_LABEL[a]} ${d[a]}`).join(' · ')}`}>
                    <div className="stat-col">
                      {ACTIONS.map((a) => d[a] > 0 && (
                        <span key={a} className={`seg seg-${a}`} style={{ height: `${(d[a] / dayMax) * 100}%` }} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="stat-axis">
                <span>{summary.byDay[0]?.day.slice(5)}</span>
                <span>오늘</span>
              </div>
              <Legend />

              <h3 className="stat-title">종류별</h3>
              <table className="stat-table">
                <tbody>
                  {summary.byType.map((t) => (
                    <tr key={t.type}>
                      <th>{typeLabel[t.type] ?? (t.type === 'custom' ? '차단 문구' : t.type)}</th>
                      <td className="bar-cell"><StackBar totals={t} max={typeMax} /></td>
                      <td className="num">{total(t)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h3 className="stat-title">사이트별</h3>
              <table className="stat-table">
                <tbody>
                  {summary.bySite.map((s) => (
                    <tr key={s.site}>
                      <th>{s.site}</th>
                      <td className="bar-cell"><StackBar totals={s} max={siteMax} /></td>
                      <td className="num">{total(s)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <div className="actions">
            <button type="button" className="danger" disabled={!stats || Object.keys(stats.days).length === 0}
              onClick={() => { if (window.confirm('모은 통계를 모두 지울까요? 되돌릴 수 없어요.')) void clear(); }}>
              기록 지우기
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
