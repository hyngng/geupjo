import { describe, expect, it } from 'vitest';
import { buildAutomaticPlan } from '../../src/engine/automatic';
import type { Detection, Settings } from '../../src/shared/types';

const phone: Detection = { type: 'phone', level: 'L1', start: 4, end: 17, text: '010-1234-5678', score: 0.99, reason: '형식 일치' };
const name: Detection = { type: 'name', level: 'L2', start: 4, end: 7, text: '김민준', score: 0.9, reason: '로컬 모델' };
const base = { alertLevel: 'normal', defaultAction: 'mask' } satisfies Pick<Settings, 'alertLevel' | 'defaultAction'>;

describe('buildAutomaticPlan', () => {
  it('applies the configured action without requiring a confirmation choice', () => {
    const plan = buildAutomaticPlan('연락처 010-1234-5678', [phone], base);
    expect(plan.text).toBe('연락처 010-****-****');
    expect(plan.actions.map(({ choice }) => choice)).toEqual(['mask']);
  });

  it('uses the global default and falls back to masking for unsupported L1 generalization', () => {
    const plan = buildAutomaticPlan('연락처 010-1234-5678', [phone], { ...base, defaultAction: 'generalize' });
    expect(plan.text).toBe('연락처 010-****-****');
    expect(plan.actions[0]?.choice).toBe('mask');
  });

  it('generalizes supported contextual findings', () => {
    const plan = buildAutomaticPlan('이름: 김민준', [name], { ...base, defaultAction: 'generalize' });
    expect(plan.text).toBe('이름: 누군가');
    expect(plan.actions[0]?.choice).toBe('generalize');
  });

  it('always masks invoice findings even when the default action is generalize', () => {
    const invoice: Detection = {
      type: 'invoice', level: 'L2', start: 4, end: 16, text: '123456789012', score: 0.9, reason: '가짜 송장 결과',
    };
    const plan = buildAutomaticPlan('운송장 123456789012', [invoice], { ...base, defaultAction: 'generalize' });
    expect(plan.text).toBe('운송장 ********9012');
    expect(plan.actions[0]?.choice).toBe('mask');
  });

  it('processes low-score NER argmax findings without a client score floor', () => {
    const school: Detection = {
      type: 'school', level: 'L2', start: 0, end: 4, text: '예시학교',
      score: 0.437, reason: '로컬 NER 모델', source: 'ner',
    };
    const plan = buildAutomaticPlan('예시학교', [school], { ...base, defaultAction: 'generalize' });
    expect(plan.text).toBe('학교');
    expect(plan.actions).toHaveLength(1);
  });

  it('leaves explicitly handled ranges and ignored findings untouched', () => {
    const plan = buildAutomaticPlan('연락처 010-1234-5678', [phone], base, [{ type: 'phone', start: 4, end: 17 }]);
    expect(plan.text).toBe('연락처 010-1234-5678');
    expect(plan.actions).toEqual([]);
    expect(buildAutomaticPlan('연락처 010-1234-5678', [{ ...phone, score: 0.7 }], { ...base, alertLevel: 'low' }).actions).toEqual([]);
  });
});
