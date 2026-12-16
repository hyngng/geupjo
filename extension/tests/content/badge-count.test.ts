import { describe, expect, it } from 'vitest';
import { choiceForDraft, countRemainingDetections, DocumentState } from '../../entrypoints/content/state';
import { detectSync, judge } from '../../src/engine';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';
import { decisionKey, renderPlan, type DecisionMap, type InlineTransition } from '../../src/engine/transform';
import type { Detection } from '../../src/shared/types';

describe('countRemainingDetections', () => {
  it('명시적 이메일·카드번호가 실제 처리 대상과 배지 건수에서 동일하게 계산된다', () => {
    const text = '- 이메일: minjun.kim94@example.com\n- 카드번호: 1234-5678-9012-3456';
    const detections = detectSync(text, { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set() });
    const visible = detections.filter((detection) => judge(detection, 'normal') !== 'ignore');
    expect(visible.map(({ type }) => type)).toEqual(['email', 'card']);

    const decisions: DecisionMap = new Map(visible.map((detection) => [decisionKey(detection), 'mask']));
    const plan = renderPlan(text, visible, decisions);
    expect(plan.text).toContain('m***@example.com');
    expect(plan.text).toContain('****-****-****-3456');
    expect(countRemainingDetections(visible, decisions, plan.edits)).toBe(0);
  });

  it('draft 탐지 항목에 저장된 선택을 기준으로 남은 건수를 계산한다', () => {
    const name: Detection = {
      type: 'name', level: 'L2', start: 8, end: 12, text: '가상인물', score: 0.9, reason: 'synthetic name',
    };
    const date: Detection = {
      type: 'birthdate', level: 'L2', start: 20, end: 31, text: '2000년 1월 2일', score: 0.9, reason: 'synthetic date',
    };
    const decisions: DecisionMap = new Map([
      [decisionKey(name), 'generalize'],
      [decisionKey(date), 'mask'],
    ]);

    const edits: InlineTransition[] = [
      { start: name.start, end: name.end, replacement: '가***' },
      { start: date.start, end: date.end, replacement: '****년 *월 *일' },
    ];
    expect(countRemainingDetections([name, date], decisions, edits)).toBe(0);
    decisions.set(decisionKey(date), 'keep');
    expect(countRemainingDetections([name, date], decisions, edits)).toBe(1);
  });

  it('실제 치환 편집이 없는 항목은 선택 상태만으로 완료 처리하지 않는다', () => {
    const email: Detection = {
      type: 'email', level: 'L1', start: 0, end: 14, text: 'a@example.com', score: 0.9, reason: 'synthetic email',
    };
    const decisions: DecisionMap = new Map([[decisionKey(email), 'mask']]);
    expect(countRemainingDetections([email], decisions, [])).toBe(1);
  });

  it('일괄 일반화 중 미지원 유형이 마스킹 대체돼도 메뉴에는 일반화를 표시한다', () => {
    const phone: Detection = {
      type: 'phone', level: 'L1', start: 0, end: 13, text: '010-1234-5678', score: 0.9, reason: 'synthetic phone',
    };
    const name: Detection = {
      type: 'name', level: 'L2', start: 20, end: 24, text: '가상인물', score: 0.9, reason: 'synthetic name',
    };
    const decisions: DecisionMap = new Map([
      [decisionKey(phone), 'mask'],
      [decisionKey(name), 'generalize'],
    ]);

    expect(choiceForDraft([phone, name], decisions, null)).toBe('mixed');
    expect(choiceForDraft([phone, name], decisions, 'generalize')).toBe('generalize');
  });

  it('편집기 쓰기 진행 중에는 작업중 상태가 되고, 검증 완료 후 체크 또는 건수로 전환된다', () => {
    const doc = new DocumentState(DEFAULT_SETTINGS, []);
    const baseText = '연락처 010-1234-5678';
    const detections = detectSync(baseText, doc.options());
    doc.text = baseText;
    doc.detections = detections;
    expect(doc.isBusy()).toBe(false);
    expect(doc.remainingCount()).toBe(1);

    const maskedText = '연락처 010-****-5678';
    const decisions: DecisionMap = new Map(detections.map((d) => [decisionKey(d), 'mask']));
    const plan = renderPlan(baseText, detections, decisions);
    doc.draft = {
      baseText,
      detections,
      decisions,
      batchChoice: 'mask',
      renderedText: maskedText,
      edits: plan.edits,
      verifiedText: baseText,
      verifiedEdits: [],
    };
    expect(doc.isBusy()).toBe(true);

    doc.draft.verifiedText = maskedText;
    doc.draft.verifiedEdits = plan.edits;
    expect(doc.isBusy()).toBe(false);
    expect(doc.remainingCount()).toBe(0);

    // 역방향(체크 → 작업중 → 숫자)
    doc.draft.decisions.set(decisionKey(detections[0]!), 'keep');
    doc.draft.batchChoice = 'keep';
    doc.draft.renderedText = baseText;
    doc.draft.edits = [];
    expect(doc.isBusy()).toBe(true);

    doc.draft.verifiedText = baseText;
    doc.draft.verifiedEdits = [];
    expect(doc.isBusy()).toBe(false);
    expect(doc.remainingCount()).toBe(1);
  });
});
