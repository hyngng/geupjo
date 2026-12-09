import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, isBounded, SCORE } from '../context';

// 대한민국 여권번호
// - 구형: 영문 1자 + 숫자 8자리      (M12345678)
// - 신형(2021~): 영문 1자 + 숫자 3자리 + 영문 1자 + 숫자 4자리 (M123A4567)
// 제품 코드 등과 모양이 같아서 문맥이 없으면 "확인 필요(0.5~0.8)"까지만 올린다
const PASSPORT = /[A-Z]\d{8}|[A-Z]\d{3}[A-Z]\d{4}/g;
// 여권 종류 기호: M(일반 복수), S(일반 단수), R(거주), G(관용), D(외교)
const TYPE_LETTERS = /^[MSRGD]/;
const POSITIVE = ['여권', 'passport', 'Passport', 'PASSPORT', '출국', '입국', '비자', '항공권'];

export function detectPassport(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(PASSPORT)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (!isBounded(text, start, end)) continue;

    const ctx = around(text, start, end);
    let score = SCORE.pattern;
    const reasons = ['여권번호 형식'];
    if (TYPE_LETTERS.test(m[0])) { score += 0.1; reasons.push('여권 종류 기호'); }
    if (hasAny(ctx, POSITIVE)) { score += SCORE.validated; reasons.push('여권 문맥'); }

    out.push({ type: 'passport', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
