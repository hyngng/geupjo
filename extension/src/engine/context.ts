// 설계 문서 2장(기준표) 공통 점수: 패턴 + 검증 + 문맥
// 이 폴더(src/engine)는 브라우저 API를 쓰지 않는 순수 TS로 유지한다 → Vitest로 바로 테스트

export const CONTEXT_WINDOW = 20; // 앞뒤 20자

export function around(text: string, start: number, end: number, win = CONTEXT_WINDOW): string {
  return text.slice(Math.max(0, start - win), Math.min(text.length, end + win));
}

export function hasAny(haystack: string, words: string[]): boolean {
  return words.some((w) => haystack.includes(w));
}

/** 앞뒤가 숫자·영문에 붙어 있으면 다른 문자열의 일부로 본다 */
export function isBounded(text: string, start: number, end: number): boolean {
  const before = text[start - 1] ?? '';
  const after = text[end] ?? '';
  return !/[0-9A-Za-z]/.test(before) && !/[0-9A-Za-z]/.test(after);
}

export function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** 점수 시작값 (테스트셋으로 조정) */
export const SCORE = {
  pattern: 0.5,
  validated: 0.3,
  invalid: -0.3,
  positiveContext: 0.2,
  negativeContext: -0.4,
} as const;

/** 공통 부정 문맥: 주문번호, 금액 등 */
export const NEGATIVE_WORDS = ['주문번호', '주문 번호', '송장', '운송장', '금액', '결제금액', '모델명', '제품번호'];

/**
 * 금액 표현: 숫자 바로 뒤의 '원' (5000원, 3만 원, 10,000원)
 * '원' 한 글자를 단어 목록에 넣으면 회원·직원·병원·원해요 안에서도 걸려 점수가 깎인다
 */
const MONEY = /\d[\d,]*\s*(?:천|만|억)?\s*원/;

/** 주문번호·금액 같은 부정 문맥이 있는지 */
export function hasNegativeContext(ctx: string): boolean {
  return hasAny(ctx, NEGATIVE_WORDS) || MONEY.test(ctx);
}

/** 전각 ASCII·숫자와 전각 공백을 같은 길이의 ASCII 문자로 바꿔 탐지한다. */
export function normalizeDetectionText(text: string): string {
  return Array.from(text, (char) => {
    const code = char.codePointAt(0)!;
    if (code === 0x3000) return ' ';
    if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0);
    return char;
  }).join('');
}
