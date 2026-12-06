import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, isBounded, NEGATIVE_WORDS, SCORE } from '../context';

// 계좌번호: 은행마다 형식이 달라 숫자만으로는 구분할 수 없다 → 문맥 필수
// 예) 110-123-456789(신한), 1002-123-456789(우리), 3333-01-1234567(카카오뱅크), 123456-78-901234(국민)
// 하이픈으로 나뉜 2~4묶음, 또는 붙여 쓴 숫자. 숫자 개수는 10~14자리
// (공백 구분은 허용하지 않는다: "110-123-456789 123가4567" 처럼 뒤 숫자와 이어져 길이 초과로 놓치는 문제)
const ACCOUNT = /\d{2,6}(?:-\d{2,7}){1,3}|\d{10,14}/g;

// 계좌 문맥이 하나도 없으면 탐지하지 않는다
const KEYWORDS = ['계좌', '입금', '송금', '이체', '예금주', '은행', '뱅크', '통장', '환불'];
const BANKS = [
  '국민', 'KB', '신한', '우리', '하나', '농협', 'NH', '기업', 'IBK', '카카오', '토스', '케이뱅크',
  '새마을', '신협', '우체국', '수협', 'SC', '씨티', '대구', '부산', '경남', '광주', '전북', '제주', '산업',
];

// 전화번호 형태는 phone 탐지기가 맡는다 (입금 후 010-1234-5678 로 문자 같은 문장)
const PHONE_SHAPED = /^(?:01[016789]\d{7,8}|02\d{7,8}|0(?:3[1-3]|4[1-4]|5[1-5]|6[1-4])\d{7,8}|070\d{7,8})$/;

export function detectAccount(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(ACCOUNT)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (!isBounded(text, start, end)) continue;
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 14) continue;
    if (PHONE_SHAPED.test(digits)) continue;

    const ctx = around(text, start, end);
    const hasKeyword = hasAny(ctx, KEYWORDS);
    const hasBank = hasAny(ctx, BANKS);
    if (!hasKeyword && !hasBank) continue; // 문맥 필수

    let score = SCORE.pattern + SCORE.validated; // 숫자 형식 + 계좌 문맥 확인
    const reasons = ['계좌번호 형식, 계좌 문맥'];
    if (hasKeyword && hasBank) { score += 0.1; reasons.push('은행명'); }
    if (hasAny(ctx, NEGATIVE_WORDS)) { score += SCORE.negativeContext; reasons.push('주문·금액 문맥(감점)'); }

    out.push({ type: 'account', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
