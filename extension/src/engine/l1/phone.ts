import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, isBounded, NEGATIVE_WORDS, SCORE } from '../context';

// 휴대전화: 010-XXXX-XXXX, 구번호 011·016·017·018·019 (+3~4자리), 구분자는 하이픈·공백·점 허용
const MOBILE = /01[016789][-. ]?\d{3,4}[-. ]?\d{4}/g;
// 유선·인터넷전화: 02, 031~064, 070
const LANDLINE = /(?:02|0(?:3[1-3]|4[1-4]|5[1-5]|6[1-4])|070)[-. ]?\d{3,4}[-. ]?\d{4}/g;
// 대표번호·수신자부담 (개인정보 아님)
const REPRESENTATIVE = /^(15|16|18)\d{2}|^080/;

const POSITIVE = ['연락처', '번호', '폰', '전화', '문자', '핸드폰', '휴대폰', 'tel'];

export function detectPhone(text: string): Detection[] {
  const out: Detection[] = [];
  for (const re of [MOBILE, LANDLINE]) {
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      if (!isBounded(text, start, end)) continue;
      const digits = m[0].replace(/\D/g, '');
      if (REPRESENTATIVE.test(digits)) continue;
      if (digits.length < 9 || digits.length > 11) continue;

      const ctx = around(text, start, end);
      let score = SCORE.pattern + SCORE.validated;
      const reasons = ['전화번호 형식'];
      if (hasAny(ctx, POSITIVE)) { score += SCORE.positiveContext; reasons.push('연락처 문맥'); }
      if (hasAny(ctx, NEGATIVE_WORDS)) { score += SCORE.negativeContext; reasons.push('주문·금액 문맥(감점)'); }

      out.push({
        type: 'phone', level: 'L1', start, end, text: m[0],
        score: clamp01(score), reason: reasons.join(', '),
      });
    }
  }
  return out;
}
