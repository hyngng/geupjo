import type { Detection } from '../../shared/types';
import { around, clamp01, SCORE } from '../context';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const LOW = [/@example\.(com|org|net)$/i, /^no-?reply@/i];
const EMAIL_CONTEXT = /(?:이메일|전자우편|메일|e-?mail|email)/i;

export function detectEmail(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(EMAIL)) {
    const start = m.index!;
    const end = start + m[0].length;
    const hasEmailContext = EMAIL_CONTEXT.test(around(text, start, end));
    let score = SCORE.pattern + SCORE.validated;
    const reasons = ['이메일 형식'];
    // example.com·no-reply는 주변 이메일 문맥 없이 단독으로 나온 값만 낮춘다.
    // 이메일 문맥이 함께 있으면 실제 사용자의 값으로 취급한다.
    if (!hasEmailContext && LOW.some((re) => re.test(m[0]))) { score += SCORE.negativeContext; reasons.push('예시·발신전용 주소(감점)'); }
    out.push({ type: 'email', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
