import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, hasNegativeContext, isBounded, SCORE } from '../context';

// 13~19자리, 4자리마다 하이픈·공백 허용
const CARD = /\d(?:[- ]?\d){12,18}/g;
const POSITIVE = ['카드', '결제', '유효기간', 'CVC', 'cvc'];

export function luhn(num: string): boolean {
  const d = num.replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

export function detectCard(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(CARD)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (!isBounded(text, start, end)) continue;
    if (!luhn(m[0])) continue; // Luhn 필수

    const ctx = around(text, start, end);
    let score = SCORE.pattern + SCORE.validated;
    const reasons = ['카드번호 형식, Luhn 검증 통과'];
    if (hasAny(ctx, POSITIVE)) { score += SCORE.positiveContext; reasons.push('카드 문맥'); }
    if (hasNegativeContext(ctx)) { score += SCORE.negativeContext; reasons.push('주문·금액 문맥(감점)'); }

    out.push({ type: 'card', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
