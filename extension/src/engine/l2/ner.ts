// L2 NER(KoELECTRA) 출력 해석. 브라우저 API 없이 동작해서 Node 에서 테스트한다.
// 1) 토큰 → 원문 글자 위치
// 2) 토큰별 BIO 라벨 → 글자 구간
// 3) 후처리 (model/eval/README.md 평가 결과 기준)
// 4) 모델 확신도 → 탐지 점수 (종류별 기준)

import type { Detection, PiiType } from '../../shared/types';

export type NerLabel = 'NAME' | 'ADDRESS' | 'SCHOOL' | 'COMPANY' | 'BIRTH';

export interface NerSpan {
  label: NerLabel;
  start: number; // 문장 기준, end 미포함
  end: number;
  score: number; // 구간 안 토큰 확신도의 최솟값 (0~1)
}

const SPECIAL = new Set(['[CLS]', '[SEP]', '[PAD]']);
const BREAK = /[\s.,!?()[\]/:~'"]/; // [UNK] 이 덮는 범위의 끝
const WORD = /[가-힣A-Za-z0-9]/;

/**
 * WordPiece 토큰 문자열을 원문 위치로 되돌린다. 특수 토큰·정렬 실패는 null.
 * 토크나이저가 소문자 변환·악센트 제거를 하지 않으므로(tokenizer_config.json) 조각을 그대로 이어 붙이면 원문과 같다.
 */
export function tokenOffsets(text: string, tokens: string[]): ([number, number] | null)[] {
  const out: ([number, number] | null)[] = [];
  let pos = 0;
  for (const t of tokens) {
    if (SPECIAL.has(t)) { out.push(null); continue; }
    const sub = t.startsWith('##');
    if (!sub) while (pos < text.length && /\s/.test(text.charAt(pos))) pos++;
    if (t === '[UNK]') {
      const s = pos;
      while (pos < text.length && !BREAK.test(text.charAt(pos))) pos++;
      if (pos === s) pos++;
      out.push([s, pos]);
      continue;
    }
    const piece = sub ? t.slice(2) : t;
    if (text.startsWith(piece, pos)) { out.push([pos, pos + piece.length]); pos += piece.length; }
    else out.push(null);
  }
  return out;
}

/** logits: [토큰 수 x 라벨 수] 를 펼친 배열. id2label 예: { 0: 'O', 1: 'B-NAME', ... } */
export function decodeBio(
  offsets: ([number, number] | null)[],
  logits: ArrayLike<number>,
  numLabels: number,
  id2label: Record<string | number, string>,
): NerSpan[] {
  const spans: NerSpan[] = [];
  let cur: NerSpan | null = null;
  for (let i = 0; i < offsets.length; i++) {
    const off = offsets[i];
    if (!off) continue;
    let best = 0, max = -Infinity;
    for (let k = 0; k < numLabels; k++) {
      const v = logits[i * numLabels + k]!;
      if (v > max) { max = v; best = k; }
    }
    let sum = 0;
    for (let k = 0; k < numLabels; k++) sum += Math.exp(logits[i * numLabels + k]! - max);
    const conf = 1 / sum; // softmax(best)

    const label = id2label[best] ?? 'O';
    if (label === 'O') { cur = null; continue; }
    const [tag, type] = label.split('-') as ['B' | 'I', NerLabel];
    if (cur && cur.label === type && (tag === 'I' || off[0] === cur.end)) {
      cur.end = off[1];
      cur.score = Math.min(cur.score, conf);
    } else {
      cur = { label: type, start: off[0], end: off[1], score: conf };
      spans.push(cur);
    }
  }
  return spans;
}

/**
 * 후처리 (평가 결과 기준, model/eval/README.md)
 * - 숫자 중간에서 끊긴 구간은 버린다 ("977대대"의 "97")
 * - 주소가 단어 중간에서 시작하면 단어 시작까지 넓힌다 ("판교역로"의 "역로" → "판교역로")
 * - 주소 외 종류가 단어 중간에서 시작하면 버린다 ("부르조아"의 "조")
 */
export function refineSpans(text: string, spans: NerSpan[]): NerSpan[] {
  const out: NerSpan[] = [];
  for (const s of spans) {
    let { start } = s;
    const { end } = s;
    if (end < text.length && /\d/.test(text.charAt(end - 1)) && /\d/.test(text.charAt(end))) continue;
    if (start > 0 && WORD.test(text.charAt(start - 1))) {
      if (s.label !== 'ADDRESS') continue;
      while (start > 0 && WORD.test(text.charAt(start - 1))) start--;
    }
    out.push({ ...s, start });
  }
  return out;
}

const TYPE: Record<NerLabel, PiiType> = {
  NAME: 'name', ADDRESS: 'address', SCHOOL: 'school', COMPANY: 'company', BIRTH: 'birthdate',
};
const KO: Record<NerLabel, string> = {
  NAME: '이름', ADDRESS: '주소', SCHOOL: '학교', COMPANY: '회사', BIRTH: '생년월일',
};

/**
 * 종류별 기준 확신도. 이 값 이상이면 팝업 대상(점수 0.8~1.0).
 * 기준보다 REVIEW_MARGIN 만큼 낮은 구간은 "확인 필요"(0.5~0.8), 그 아래는 버린다.
 * 주소는 맞게 잡아도 확신도가 0.4~0.6으로 낮게 나와 기준을 낮게 둔다. (model/eval/README.md)
 */
export const NER_THRESHOLDS: Record<NerLabel, number> = {
  NAME: 0.85, SCHOOL: 0.6, COMPANY: 0.5, ADDRESS: 0.4, BIRTH: 0.85,
};
const REVIEW_MARGIN = 0.2;

/** 모델 확신도를 판정 점수로 바꾼다. 버릴 구간이면 null */
export function nerScore(label: NerLabel, confidence: number): number | null {
  const th = NER_THRESHOLDS[label];
  if (confidence >= th) return 0.8 + 0.2 * ((confidence - th) / Math.max(1 - th, 1e-6));
  if (confidence >= th - REVIEW_MARGIN) return 0.5 + 0.3 * ((confidence - (th - REVIEW_MARGIN)) / REVIEW_MARGIN);
  return null;
}

export function toDetection(sentence: string, s: NerSpan): Detection | null {
  const score = nerScore(s.label, s.score);
  if (score === null) return null;
  return {
    type: TYPE[s.label], level: 'L2', start: s.start, end: s.end,
    text: sentence.slice(s.start, s.end),
    score: Math.min(1, score),
    reason: `AI 모델이 ${KO[s.label]}(으)로 판단 (확신도 ${Math.round(s.score * 100)}%)`,
  };
}
