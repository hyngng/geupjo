import type { Detection } from '../../shared/types';
import { clamp01 } from '../context';

// API 키·토큰 (PRD 페르소나: 설정 파일을 통째로 AI에 붙여넣는 개발자)
// 1) 서비스별 접두사가 확실한 키 → 점수 1.0
// 2) key/secret/token = "값" 형태의 할당 문맥 → 값만 0.8
const KNOWN: { name: string; re: RegExp }[] = [
  { name: 'Anthropic', re: /sk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: 'OpenAI', re: /sk-(?!ant-)(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}/g },
  { name: 'GitHub', re: /gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}/g },
  { name: 'AWS', re: /(?:AKIA|ASIA)[0-9A-Z]{16}/g },
  { name: 'Google', re: /AIza[0-9A-Za-z_-]{35}/g },
  { name: 'Slack', re: /xox[abprs]-[A-Za-z0-9-]{10,}/g },
  { name: 'Stripe', re: /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { name: 'JWT', re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g },
];

// API_KEY=..., "client_secret": "...", password: ...
const ASSIGNMENT =
  /\b[\w.-]*(?:api[_-]?key|secret|token|passw(?:or)?d|pwd|access[_-]?key)[\w.-]*["']?\s*[:=]\s*["']?([A-Za-z0-9_\-./+=]{12,})/gi;

/** 키 문자 앞뒤에 다른 키 문자가 붙어 있으면 더 긴 문자열의 일부로 본다 */
function isKeyBounded(text: string, start: number, end: number): boolean {
  const re = /[A-Za-z0-9_-]/;
  return !re.test(text[start - 1] ?? '') && !re.test(text[end] ?? '');
}

/** 숫자·소문자·대문자 중 두 종류 이상 섞여 있어야 무작위 값으로 본다 (예: "your_api_key_here" 제외) */
function looksRandom(v: string): boolean {
  const kinds = [/\d/, /[a-z]/, /[A-Z]/].filter((re) => re.test(v)).length;
  return kinds >= 2 && !/^(?:x+|\*+)$|^(?:your|example|changeme|dummy)/i.test(v);
}

export function detectApiKey(text: string): Detection[] {
  const out: Detection[] = [];

  for (const { name, re } of KNOWN) {
    for (const m of text.matchAll(re)) {
      const start = m.index!;
      const end = start + m[0].length;
      if (!isKeyBounded(text, start, end)) continue;
      out.push({ type: 'apiKey', level: 'L1', start, end, text: m[0], score: 1, reason: `${name} 키 형식` });
    }
  }

  for (const m of text.matchAll(ASSIGNMENT)) {
    const value = m[1]!;
    const start = m.index! + m[0].lastIndexOf(value);
    const end = start + value.length;
    if (!looksRandom(value)) continue;
    if (out.some((d) => start < d.end && d.start < end)) continue; // 이미 서비스별 키로 잡힘
    out.push({ type: 'apiKey', level: 'L1', start, end, text: value, score: clamp01(0.8), reason: '키·비밀번호 할당 문맥' });
  }

  return out;
}
