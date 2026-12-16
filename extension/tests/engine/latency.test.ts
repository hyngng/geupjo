import { describe, expect, it } from 'vitest';
import { detectSync } from '../../src/engine';
import { buildAutomaticPlan } from '../../src/engine/automatic';
import { planTransitionEdits } from '../../src/engine/transform';
import { ALL_PII_TYPES, type PiiType } from '../../src/shared/types';

// 가짜 값만 사용한다. L1·규칙 L2의 동기 탐지와 전송 직전 계획 생성의 p95를 잰다.
// NER(offscreen WASM)은 브라우저 실행이 필요해 이 측정에 포함하지 않는다.
const SENTENCES = [
  '연락처 010-1234-5678로 문자 보내 주세요.',
  '주민번호 900101-1234567은 예시 값입니다.',
  '카드번호 4111-1111-1111-1111 결제 내역을 정리해 줘.',
  '계좌번호 110-123-456789 국민은행으로 입금해 주세요.',
  '이메일 hong@example.test 로 회신 부탁해요.',
  '여권번호 M12345678 출국 일정을 알려줘.',
  '차량번호 서울12가3456 주차 위치를 찾아줘.',
  'API 키 sk-test-abcdefghijklmnopqrstuvwxyz123456 노출됐어요.',
  '저는 홍길동입니다. 자기소개서를 다듬어 주세요.',
  '김철수 씨에게 보낼 사과 문자를 써줘.',
  '주소: 성남시 수정구 예시로 123 101동 202호',
  '회사명: 가상테크, 학교: 예시대학교',
  '생일은 2001년 2월 3일입니다.',
  '송장번호 12345678901234 배송 조회해 줘.',
  '오늘 날씨가 어때? 내일 일정도 알려줘.',
  '이 문장에는 개인정보가 전혀 들어 있지 않습니다.',
];

const opts = {
  enabledTypes: Object.fromEntries(ALL_PII_TYPES.map((type) => [type, true])) as Record<PiiType, boolean>,
  exceptions: [],
  sessionIgnored: new Set<string>(),
};
const settings = { alertLevel: 'normal' as const, defaultAction: 'mask' as const };

function measure(run: () => void, warmup = 10, iterations = 80): { p50: number; p95: number } {
  const samples: number[] = [];
  for (let i = 0; i < warmup; i++) run();
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    run();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return {
    p50: samples[Math.floor(samples.length * 0.5)]!,
    p95: samples[Math.floor((samples.length - 1) * 0.95)]!,
  };
}

describe('detection and send-plan latency budget', () => {
  it('keeps synchronous L1 + rule L2 detection within 10ms p95 per sentence', () => {
    const result = measure(() => {
      for (const sentence of SENTENCES) detectSync(sentence, opts);
    });
    const perSentence = { p50: result.p50 / SENTENCES.length, p95: result.p95 / SENTENCES.length };
    console.log(`sync detection per sentence: p50=${perSentence.p50.toFixed(3)}ms p95=${perSentence.p95.toFixed(3)}ms`);
    expect(perSentence.p95).toBeLessThan(10);
  });

  it('keeps send-time planning within 30ms p95', () => {
    const prepared = SENTENCES.map((sentence) => ({ sentence, detections: detectSync(sentence, opts) }));
    const result = measure(() => {
      for (const { sentence, detections } of prepared) {
        if (!detections.length) continue;
        const plan = buildAutomaticPlan(sentence, detections, settings);
        planTransitionEdits(sentence, sentence, plan.text, [], plan.edits);
      }
    });
    console.log(`send plan (16 sentences): p50=${result.p50.toFixed(3)}ms p95=${result.p95.toFixed(3)}ms`);
    expect(result.p95).toBeLessThan(30);
  });
});
