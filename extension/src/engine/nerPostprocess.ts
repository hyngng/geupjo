// 최종 L2 모델의 후처리. 모델이 만든 BIO 구간을 화면에 보여 줄 형태로 다듬는다.
// 규칙과 순서는 `docs/model-handoff.md` 3-4절, 참고 구현은 `model/scripts/ref_infer.py`를 따른다.
// 엔진 규칙대로 DOM·chrome.* 를 쓰지 않는다.

import type { NerEntityType, NerSpan } from './ner';

const WORD = /[가-힣A-Za-z0-9]/;
const DIGIT = /\d/;

const PARTICLES = [
  '이에요', '이야', '이다', '이고', '이라', '이요', '인데', '예요', '까지', '부터',
  '에서', '이', '가', '은', '는', '을', '를', '에', '도', '만', '요',
];
const PARTICLE_PATTERN = [...new Set(PARTICLES)].sort((a, b) => b.length - a.length).join('|');
const BIRTH_TRIM = new RegExp(`^(.*(?:일|\\d\\.?))(?:${PARTICLE_PATTERN})$`);
const DROP_TYPES: ReadonlySet<NerEntityType> = new Set(['company']);

// 숫자 없는 주소를 이름·학교명으로 바꾸거나 버리는 문맥 규칙.
const SCHOOL_END = /(대학교|대학|대|고등학교|고교|고|중학교|중|초등학교|초|학교|과학고|외고|예고|여고|여중|부고)$/;
const PLACE_AFTER = /^[가-힣]*\s*(?:[가-힣]+캠퍼스\s*)?(?:근처|앞(?!으로)|정문|후문|입구|역(?=$|[^가-힣]|에|으로|로|쪽|까지|앞|근처|이|은|을|도|서|부터)|사거리|건너편|맞은편|옆|[가-힣]*정류장|정류소|[가-힣]*병원|[가-힣]*의료원|대교)/;
const GENERIC_SCHOOL = /^(?:[가-힣]{1,2}\s+)?(?:대학교|대학|대학원|초등학교|중학교|고등학교|학교)$|^[가-힣]+캠퍼스$/;
const BUILDING_END = /(타워|빌딩|센터|프라자|플라자|아파트|빌라|맨션|오피스텔|타운|하우스|캐슬|파크|마을|단지|스퀘어|몰|관)$/;

// 모델이 성 한 글자만 잡았을 때 이름 전체로 넓히는 데 쓰는 목록.
const SURNAME2 = ['남궁', '황보', '제갈', '선우', '독고', '사공', '서문', '동방'];
const SURNAME1 = new Set('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부피');
const NAME_STOP2 = new Set('이가은는을를의도만랑와과야아께에씨님');
const TITLE_AFTER = /^(팀장|과장|대리|부장|차장|사장|사원|주임|선생|교수|이사|전무|상무|실장|원장|선배|후배|회장|국장|소장|반장|기사|씨|님)/;
const SCHOOL_COMPLETE: readonly (readonly [string, string])[] = [
  ['대', '학교'], ['고', '등학교'], ['중', '학교'], ['초', '등학교'], ['대학', '교'],
];

function hasDigit(text: string, span: NerSpan): boolean {
  return DIGIT.test(text.slice(span.start, span.end));
}

function looksLikeName(value: string): boolean {
  if (!/^[가-힣]{2,4}$/.test(value) || BUILDING_END.test(value)) return false;
  return (SURNAME2.includes(value.slice(0, 2)) && value.length >= 3) || SURNAME1.has(value[0]!);
}

function trimBirthParticle(text: string, span: NerSpan): NerSpan {
  if (span.type !== 'birthdate') return span;
  const match = BIRTH_TRIM.exec(text.slice(span.start, span.end));
  if (!match?.[1] || !DIGIT.test(match[1])) return span;
  return { ...span, end: span.start + match[1].length };
}

/** 이름·학교명을 짧게 끊어 잡은 구간을 이어지는 단어 끝까지 넓힌다. */
function extendSpan(text: string, span: NerSpan): NerSpan {
  const value = text.slice(span.start, span.end);
  if (span.type === 'name' && value.length === 1) {
    const word = /^[가-힣]+/.exec(text.slice(span.start))?.[0] ?? value;
    if (SURNAME2.includes(word.slice(0, 2)) && word.length >= 3) {
      return { ...span, end: span.start + Math.min(word.length, 4) };
    }
    if (!SURNAME1.has(value) || TITLE_AFTER.test(word.slice(1))) return span;
    if (word.length >= 3) return { ...span, end: span.start + 3 };
    if (word.length === 2 && !NAME_STOP2.has(word[1]!)) return { ...span, end: span.start + 2 };
    return span;
  }
  if ((span.type === 'school' || span.type === 'address') && !hasDigit(text, span)) {
    for (const [ending, rest] of SCHOOL_COMPLETE) {
      if (value.endsWith(ending) && text.startsWith(rest, span.end)) {
        return { ...span, end: span.end + rest.length };
      }
    }
  }
  return span;
}

/** 숫자 없는 주소와 장소로 쓰인 학교명을 정리한다. */
function applyContextRules(text: string, spans: NerSpan[]): NerSpan[] {
  const extended = spans.map((span) => extendSpan(text, span));
  const numericAddresses = extended.filter((span) => span.type === 'address' && hasDigit(text, span));

  const touching = (span: NerSpan, afterOnly = false): boolean => numericAddresses.some((address) => {
    if (address.start >= span.end && address.start - span.end <= 2 &&
      !text.slice(span.end, address.start).trim()) return true;
    return !afterOnly && address.end <= span.start && span.start - address.end <= 2 &&
      !text.slice(address.end, span.start).trim();
  });

  const out: NerSpan[] = [];
  for (let span of extended) {
    const value = text.slice(span.start, span.end).trim();
    if (span.type === 'address' && !hasDigit(text, span)) {
      const digitNext = /^\s*\d/.test(text.slice(span.end, span.end + 3));
      if (numericAddresses.some((address) => address.end <= span.start) &&
        !touching(span, true) && !digitNext && looksLikeName(value)) {
        out.push({ ...span, type: 'name' });
        continue;
      }
      if (touching(span)) {
        out.push(span);
        continue;
      }
      const midWord = span.end < text.length && /[가-힣]/.test(text[span.end]!);
      if (!(SCHOOL_END.test(value) && value.length >= 2 && !midWord)) continue;
      span = { ...span, type: 'school' };
    }
    if (span.type === 'school' &&
      (PLACE_AFTER.test(text.slice(span.end, span.end + 20)) || GENERIC_SCHOOL.test(value))) continue;
    out.push(span);
  }
  return out;
}

/**
 * 모델 구간을 표시용으로 다듬는다: 직장명 제거 → 생년월일 끝 조사 자르기 →
 * 단어·숫자 경계 정리 → 문맥 규칙·구간 넓히기.
 */
export function refineNerSpans(
  text: string,
  spans: readonly NerSpan[],
  dropTypes: ReadonlySet<NerEntityType> = DROP_TYPES,
): NerSpan[] {
  const kept: NerSpan[] = [];
  for (const span of spans) {
    if (dropTypes.has(span.type)) continue;
    const trimmed = trimBirthParticle(text, span);
    if (trimmed.start > 0 && WORD.test(text[trimmed.start - 1]!)) continue;
    if (trimmed.end < text.length && /\d/.test(text[trimmed.end - 1]!) && /\d/.test(text[trimmed.end]!)) continue;
    kept.push(trimmed);
  }
  return applyContextRules(text, kept);
}
