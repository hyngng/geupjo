// 설계 문서 5-4 탐지 파이프라인 (동기 부분)
// 동기 경로: 정규화 → L1 → 규칙 L2 → 예외·활성 유형 필터 → 병합. 로컬 NER 결과는 watcher에서 비동기로 병합한다.

import type { Detection, PiiType, Settings } from '../shared/types';
import { detectL1 } from './l1';
import { detectL2Rules } from './l2Rules';
import { normalizeDetectionText } from './context';
import { detectBlockedPhrases, isAllowedPhrase } from './phrases';

export interface DetectOptions {
  enabledTypes: Settings['enabledTypes'];
  exceptions: string[];       // "항상 무시" 목록 (허용 문구, 화이트리스트)
  blockedPhrases?: string[];  // "항상 잡기" 목록 (차단 문구, 블랙리스트)
  sessionIgnored: Set<string>; // "개인정보 아님" (이번 탭에서만)
}

/** 입력 중·전송 시 즉시 실행하는 부분 (목표 10ms 이내) */
export function detectSync(text: string, opts: DetectOptions): Detection[] {
  const normalized = normalizeDetectionText(text);
  // 정규화는 UTF-16 길이를 바꾸지 않으므로 원문 위치(start/end)를 그대로 돌려쓸 수 있다.
  const found = [...detectL1(normalized), ...detectL2Rules(normalized)].map((d) => ({
    ...d,
    text: text.slice(d.start, d.end),
  }));
  found.push(...detectBlockedPhrases(text, opts.blockedPhrases ?? []));
  return filterAndMerge(found, opts);
}

/** NER 결과 등 나중에 온 탐지를 기존 결과와 합칠 때도 사용 */
export function filterAndMerge(found: Detection[], opts: DetectOptions): Detection[] {
  const allowed = found.filter(
    (d) =>
      // 차단 문구는 사용자가 직접 넣은 것이라 종류 스위치와 허용 목록에 걸리지 않는다
      (d.type === 'custom' || (opts.enabledTypes[d.type] && !isAllowedPhrase(d.text, opts.exceptions))) &&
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
export type Verdict = 'protect' | 'review' | 'ignore';

export function judge(d: Detection, alertLevel: Settings['alertLevel'], blocklisted = false): Verdict {
  // 강한 알림 또는 블랙리스트 도메인: 신뢰도 0.5 이상을 보호 대상으로 처리
  if (alertLevel === 'high' || blocklisted) return d.score >= 0.5 ? 'protect' : 'ignore';
  if (d.score >= 0.8) return 'protect';
  // 보통: 0.5~0.8은 보호 처리 대상으로 분류 / 낮음: 표시하지 않음
  if (alertLevel === 'normal' && d.score >= 0.5) return 'review';
  return 'ignore';
}

/**
 * 문장 분리: 줄바꿈, 또는 뒤에 공백·끝이 오는 . ! ? 기준. 위치(offset)를 함께 돌려준다.
 * 문장부호 바로 뒤에 글자가 붙어 있으면 나누지 않는다.
 * (hong@gmail.com, 010.1234.5678, 3.5 처럼 점이 들어간 값이 잘려 L1이 놓치는 문제 방지)
 */
export function splitSentences(text: string): { text: string; offset: number }[] {
  const out: { text: string; offset: number }[] = [];
  let start = 0;
  const push = (end: number) => {
    const s = text.slice(start, end);
    if (s.trim()) out.push({ text: s, offset: start });
    start = end;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') {
      push(i);
      start = i + 1; // 줄바꿈 문자는 어느 문장에도 넣지 않는다
    } else if ((c === '.' || c === '!' || c === '?') && (i + 1 === text.length || /\s/.test(text.charAt(i + 1)))) {
      push(i + 1); // 문장부호는 앞 문장에 포함
    }
  }
  push(text.length);
  return out;
}

export type { PiiType };
