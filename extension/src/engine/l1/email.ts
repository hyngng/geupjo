import type { Detection } from '../../shared/types';
import { clamp01, SCORE } from '../context';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const LOW = [/@example\.(com|org|net)$/i, /^no-?reply@/i];

export function detectEmail(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(EMAIL)) {
    const start = m.index!;
    const end = start + m[0].length;
    let score = SCORE.pattern + SCORE.validated;
    const reasons = ['이메일 형식'];
    if (LOW.some((re) => re.test(m[0]))) { score += SCORE.negativeContext; reasons.push('예시·발신전용 주소(감점)'); }
    out.push({ type: 'email', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
