import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, hasNegativeContext, isBounded, SCORE } from '../context';

// 주민등록번호(외국인등록번호 포함): YYMMDD-NNNNNNN
const RRN = /(\d{2})(\d{2})(\d{2})[- ]?([1-8])\d{6}/g;
const POSITIVE = ['주민', '등록번호', '생년월일', '주민번호'];

function isValidDate(yy: number, mm: number, dd: number, genderDigit: number): boolean {
  // 1·2·5·6: 1900년대, 3·4·7·8: 2000년대
  const century = [1, 2, 5, 6].includes(genderDigit) ? 1900 : 2000;
  const year = century + yy;
  const d = new Date(year, mm - 1, dd);
  return d.getFullYear() === year && d.getMonth() === mm - 1 && d.getDate() === dd && d <= new Date();
}

/** 구형 체크섬. 2020년 10월 이후 발급분은 맞지 않을 수 있어 가산점으로만 사용 */
function legacyChecksum(digits: string): boolean {
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  const sum = w.reduce((acc, wi, i) => acc + wi * Number(digits[i]), 0);
  return (11 - (sum % 11)) % 10 === Number(digits[12]);
}

export function detectRrn(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(RRN)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (!isBounded(text, start, end)) continue;

    const yy = Number(m[1]), mm = Number(m[2]), dd = Number(m[3]), g = Number(m[4]);
    if (!isValidDate(yy, mm, dd, g)) continue; // 날짜가 아니면 제외

    const digits = m[0].replace(/\D/g, '');
    const ctx = around(text, start, end);
    let score = SCORE.pattern + SCORE.validated;
    const reasons = ['주민번호 형식, 유효한 생년월일'];
    if (legacyChecksum(digits)) { score += 0.1; reasons.push('체크섬 일치'); }
    if (hasAny(ctx, POSITIVE)) { score += SCORE.positiveContext; reasons.push('주민번호 문맥'); }
    if (hasNegativeContext(ctx)) { score += SCORE.negativeContext; reasons.push('주문·금액 문맥(감점)'); }

    out.push({ type: 'rrn', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
