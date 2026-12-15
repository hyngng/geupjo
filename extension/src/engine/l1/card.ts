import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, isBounded, NEGATIVE_WORDS, SCORE } from '../context';

// 13~19자리, 4자리마다 하이픈·공백 허용
const CARD = /\d(?:[- ]?\d){12,18}/g;
const POSITIVE = ['카드', '결제', '유효기간', 'CVC', 'cvc'];
const EXPLICIT_CARD_LABEL = /(?:^|[-*]\s*)카드\s*번호\s*[:：]\s*$/;

function hasCardFieldLabel(text: string, start: number): boolean {
  const lineStart = text.lastIndexOf('\n', start - 1) + 1;
  return EXPLICIT_CARD_LABEL.test(text.slice(lineStart, start));
}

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

    const ctx = around(text, start, end);
    const explicitField = hasCardFieldLabel(text, start);
    const checksumValid = luhn(m[0]);
    // The checksum filters unlabelled number strings. An explicit card-number field can
    // still contain a synthetic/partial test value, so retain that high-signal context.
    if (!checksumValid && !explicitField) continue;
    // 카드번호 필드 라벨은 바로 이 숫자의 의미를 확정한다. 인접한 급여 등
    // 다른 줄의 부정 문맥이 명시된 카드번호의 점수를 깎지 않도록 한다.
    let score = explicitField ? 1 : SCORE.pattern + (checksumValid ? SCORE.validated : 0);
    const reasons = [explicitField ? '카드번호 필드 라벨' : '카드번호 형식, Luhn 검증 통과'];
    if (hasAny(ctx, POSITIVE)) { score += SCORE.positiveContext; reasons.push('카드 문맥'); }
    if (!explicitField && hasAny(ctx, NEGATIVE_WORDS)) { score += SCORE.negativeContext; reasons.push('주문·금액 문맥(감점)'); }

    out.push({ type: 'card', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
