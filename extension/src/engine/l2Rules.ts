import type { Detection } from '../shared/types';
import { around, clamp01, hasAny } from './context';

const NAME_PATTERNS = [
  /(?:저는|제\s*이름은|이름은|성명은?)\s*([가-힣]{2,4})(?=\s*(?:입니다|이에요|예요|이고|씨(?:는|가|를)?))/g,
  /([가-힣]{2,4})\s*씨(?:는|가|를|와|의)/g,
];
const LABELED_PERSON = /(?:이름|성명|배우자|자녀|담당자)\s*[:：]\s*([가-힣]{2,4})(?=$|[\s,;()])/gm;
const LABELED_COMPANY = /(?:회사명|회사)\s*[:：]\s*([^\r\n,;]{2,40})/gm;
const LABELED_SCHOOL = /(?:학교명|학교)\s*[:：]\s*([^\r\n,;]{2,40})/gm;
const ADDRESS = /(?:(?:[가-힣]+(?:시|도)\s+))?(?:[가-힣0-9]+(?:시|군|구|읍|면|동|리)\s+){1,3}[가-힣0-9]+(?:대로|로|길)\s*\d+(?:-\d+)?(?:\s+\d+(?:동|호)){0,2}/g;
const DATE = /(?:\d{4}[-/.]\s*\d{1,2}[-/.]\s*\d{1,2}|\d{4}년\s*\d{1,2}월\s*\d{1,2}일)/g;
const NUMBER = /\d{10,14}/g;
const NAME_CONTEXT = ['저는', '제 이름', '이름은', '성명', '씨는', '씨가'];
const ADDRESS_CONTEXT = ['주소', '거주지', '집은', '배송지', '사는 곳'];
const DATE_CONTEXT = ['생일', '생년월일', '출생', '태어난 날', '생일은', '일생', '년생'];
const INVOICE_CONTEXT = ['송장', '운송장', '택배', '배송 번호', '배송조회'];
const PLACEHOLDER_VALUES = new Set(['없음', '해당없음', '미상', '비공개', '모름', '미기재']);

function validDate(year: number, month: number, day: number): boolean {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function add(out: Detection[], text: string, type: Detection['type'], start: number, end: number, reason: string) {
  out.push({ type, level: 'L2', start, end, text: text.slice(start, end), score: clamp01(0.85), reason });
}

export function detectL2Rules(text: string): Detection[] {
  const out: Detection[] = [];

  for (const pattern of NAME_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const value = match[1];
      if (!value || !hasAny(around(text, match.index!, match.index! + match[0].length), NAME_CONTEXT)) continue;
      const start = match.index! + match[0].indexOf(value);
      add(out, text, 'name', start, start + value.length, '이름 표현 문맥');
    }
  }

  // Labelled records are common in long pasted forms. A colon-delimited person field is
  // stronger evidence than unconstrained NER and recovers values the model may miss.
  for (const match of text.matchAll(LABELED_PERSON)) {
    const value = match[1];
    if (!value || PLACEHOLDER_VALUES.has(value)) continue;
    const start = match.index! + match[0].lastIndexOf(value);
    add(out, text, 'name', start, start + value.length, '개인 이름 필드 라벨');
  }

  for (const [pattern, type, reason] of [
    [LABELED_COMPANY, 'company', '회사명 필드 라벨'],
    [LABELED_SCHOOL, 'school', '학교명 필드 라벨'],
  ] as const) {
    for (const match of text.matchAll(pattern)) {
      const raw = match[1];
      const value = raw?.trim();
      if (!raw || !value || PLACEHOLDER_VALUES.has(value)) continue;
      const start = match.index! + match[0].lastIndexOf(raw) + raw.indexOf(value);
      add(out, text, type, start, start + value.length, reason);
    }
  }

  for (const match of text.matchAll(ADDRESS)) {
    const start = match.index!;
    if (!hasAny(around(text, start, start + match[0].length), ADDRESS_CONTEXT)) continue;
    add(out, text, 'address', start, start + match[0].length, '도로명 주소 형식과 주소 문맥');
  }

  for (const match of text.matchAll(DATE)) {
    const start = match.index!;
    const value = match[0];
    const ctx = around(text, start, start + value.length);
    if (!hasAny(ctx, DATE_CONTEXT)) continue;
    const parts = value.match(/\d+/g)?.map(Number) ?? [];
    if (parts.length !== 3 || !validDate(parts[0]!, parts[1]!, parts[2]!)) continue;
    add(out, text, 'birthdate', start, start + value.length, '생년월일 문맥과 유효한 날짜');
  }

  for (const match of text.matchAll(NUMBER)) {
    const start = match.index!;
    const end = start + match[0].length;
    if (!hasAny(around(text, start, end), INVOICE_CONTEXT)) continue;
    add(out, text, 'invoice', start, end, '송장·배송 문맥과 번호 형식');
  }

  return out;
}
