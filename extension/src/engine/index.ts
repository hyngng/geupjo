// 설계 문서 5-4 탐지 파이프라인 (동기 부분)
// 순서: 예외 → (치환 사전) → (금고) → L1 → (규칙 L2) → [NER L2는 비동기, 결과를 mergeDetections로 합침] → (L3) → 판정

import type { Detection, PiiType, Settings } from '../shared/types';
import { detectL1 } from './l1';

export interface DetectOptions {
  enabledTypes: Settings['enabledTypes'];
  exceptions: string[];       // "항상 무시" 목록
  sessionIgnored: Set<string>; // "개인정보 아님" (이번 탭에서만)
}

/** 입력 중·전송 시 즉시 실행하는 부분 (목표 10ms 이내) */
export function detectSync(text: string, opts: DetectOptions): Detection[] {
  const found = [
    ...detectL1(text),
    // TODO(L2 규칙 담당): detectAddressRule(text), detectNameRule(text), detectInvoiceRule(text), detectBirthdateRule(text)
  ];
  return filterAndMerge(found, opts);
}

/** NER 결과 등 나중에 온 탐지를 기존 결과와 합칠 때도 사용 */
export function filterAndMerge(found: Detection[], opts: DetectOptions): Detection[] {
  const allowed = found.filter(
    (d) =>
      opts.enabledTypes[d.type] &&
      !opts.exceptions.includes(d.text) &&
      !opts.sessionIgnored.has(d.text),
  );
  return mergeDetections(allowed);
}

const LEVEL_RANK = { L1: 0, L2: 1, L3: 2 } as const;

/** 겹치면 L1 우선, 같은 단계면 점수 높은 것, 그다음 더 긴 구간 */
export function mergeDetections(list: Detection[]): Detection[] {
  const sorted = [...list].sort(
    (a, b) =>
      LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
      b.score - a.score ||
      (b.end - b.start) - (a.end - a.start),
  );
  const kept: Detection[] = [];
  for (const d of sorted) {
    if (!kept.some((k) => d.start < k.end && k.start < d.end)) kept.push(d);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** 설계 문서 5-4 10단계 판정 */
export type Verdict = 'popup' | 'review' | 'ignore';

export function judge(d: Detection, alertLevel: Settings['alertLevel'], blocklisted = false): Verdict {
  // 높음 또는 블랙리스트 도메인: 0.5 이상이면 모두 팝업
  if (alertLevel === 'high' || blocklisted) return d.score >= 0.5 ? 'popup' : 'ignore';
  if (d.score >= 0.8) return 'popup';
  // 보통: 0.5~0.8은 "확인 필요" / 낮음: 표시하지 않음
  if (alertLevel === 'normal' && d.score >= 0.5) return 'review';
  return 'ignore';
}

/** 문장 분리: 줄바꿈과 . ! ? 기준. 위치(offset)를 함께 돌려준다 */
export function splitSentences(text: string): { text: string; offset: number }[] {
  const out: { text: string; offset: number }[] = [];
  const re = /[^.!?\n]+[.!?]?/g;
  for (const m of text.matchAll(re)) {
    if (m[0].trim()) out.push({ text: m[0], offset: m.index! });
  }
  return out;
}

export type { PiiType };
