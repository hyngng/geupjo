// L2 NER(KoELECTRA) 출력 해석. 브라우저 API 없이 동작해서 Node 에서 테스트한다.
// 1) 토큰 → 원문 글자 위치
// 2) 토큰별 BIO 라벨 → 글자 구간
// 3) 후처리 (model/eval/README.md 평가 결과 기준)
// 4) 모델 확신도 → 탐지 점수 (0.8 이상 팝업, 0.5~0.8 확인 필요, 그 아래는 버림)

import type { Detection, PiiType } from '../../shared/types';

export type NerLabel = 'NAME' | 'ADDRESS' | 'SCHOOL' | 'COMPANY' | 'BIRTH';

export interface NerSpan {
  label: NerLabel;
  start: number; // 문장 기준, end 미포함
  end: number;
  score: number; // 구간 안 토큰 확신도의 평균 (0~1)
}

type Building = NerSpan & { sum: number; count: number };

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
  const spans: Building[] = [];
  let cur: Building | null = null;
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
      cur.sum += conf;
      cur.count += 1;
      cur.score = cur.sum / cur.count;
    } else {
      cur = { label: type, start: off[0], end: off[1], score: conf, sum: conf, count: 1 };
      spans.push(cur);
    }
  }
  return spans.map(({ label, start, end, score }) => ({ label, start, end, score }));
}

/**
 * 후처리 (평가 결과 기준, model/eval/README.md)
 * - 숫자 중간에서 끊긴 구간은 버린다 ("977대대"의 "97")
 * - 주소가 단어 중간에서 시작하면 단어 시작까지 넓힌다 ("판교역로"의 "역로" → "판교역로")
 * - 주소 외 종류가 단어 중간에서 시작하면 버린다 ("부르조아"의 "조")
 * - 이미 가린 글자는 버린다: "김**"의 "김", "[이름1]" 안쪽 (우리가 바꾼 결과를 다시 개인정보로 세지 않게)
 */
export function refineSpans(text: string, spans: NerSpan[]): NerSpan[] {
  const out: NerSpan[] = [];
  for (const s of spans) {
    let { start } = s;
    const { end } = s;
    if (end < text.length && /\d/.test(text.charAt(end - 1)) && /\d/.test(text.charAt(end))) continue;
    if (text.slice(s.start, end).includes('*') || text.charAt(end) === '*') continue;
    if (/\[[^\]\s]*$/.test(text.slice(0, s.start)) && /^[^[\s]*\]/.test(text.slice(end))) continue;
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
 * 모델 확신도를 그대로 판정 점수로 쓴다. 0.5 미만이면 버린다(null).
 * 예전에는 종류별 기준(이름 0.85 등)으로 걸렀는데, 300문장 평가에서 이름 14개를 놓쳐
 * 팀원 방식(평균 확신도, 0.5 이상 표시)으로 바꿨다. 0.8 이상은 팝업, 0.5~0.8 은 "확인 필요".
 */
export const NER_MIN_SCORE = 0.5;

export function nerScore(confidence: number): number | null {
  return confidence >= NER_MIN_SCORE ? Math.min(1, confidence) : null;
}

export function toDetection(sentence: string, s: NerSpan): Detection | null {
  const score = nerScore(s.score);
  if (score === null) return null;
  return {
    type: TYPE[s.label], level: 'L2', start: s.start, end: s.end,
    text: sentence.slice(s.start, s.end),
    score,
    reason: `AI 모델이 ${KO[s.label]}(으)로 판단 (확신도 ${Math.round(s.score * 100)}%)`,
  };
}
