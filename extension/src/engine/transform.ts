// 설계 문서 5-5 치환기
// - 같은 값은 같은 치환어 ([이름1], [이름2] ...)
// - 맵은 메모리에만 두고 저장하지 않는다
// - 뒤쪽 구간부터 바꿔서 위치가 어긋나지 않게 한다

import type { Detection, PiiType } from '../shared/types';

export type Choice = 'mask' | 'generalize' | 'keep';

export class ReplacementMap {
  private map = new Map<string, string>();
  private counters = new Map<PiiType, number>();

  tokenFor(type: PiiType, value: string, label: string): string {
    const key = `${type}:${value}`;
    const hit = this.map.get(key);
    if (hit) return hit;
    const n = (this.counters.get(type) ?? 0) + 1;
    this.counters.set(type, n);
    const token = `[${label}${n}]`;
    this.map.set(key, token);
    return token;
  }
}

function keepLast(value: string, keep: number): string {
  const digits = value.replace(/\D/g, '');
  const tail = digits.slice(-keep);
  return value.replace(/\d/g, '*').replace(new RegExp(`\\*{${keep}}$`), tail);
}

export function mask(d: Detection, map: ReplacementMap): string {
  switch (d.type) {
    case 'phone':
      return d.text.replace(/^(\d{2,3})([-. ]?)\d{3,4}([-. ]?)\d{4}$/, '$1$2****$3****');
    case 'rrn':
      return d.text.replace(/^(\d{6})([- ]?)\d{7}$/, '$1$2*******');
    case 'card':
    case 'account':
    case 'passport':
    case 'invoice':
      return keepLast(d.text, 4);
    case 'email': {
      const [id = '', domain = ''] = d.text.split('@');
      return `${id.charAt(0)}***@${domain}`;
    }
    case 'vehicle':
      // 12가3456 → 12가****, 서울12가3456 → 서울12가****
      return d.text.replace(/\d{4}$/, '****');
    case 'apiKey': {
      // 설계 문서 5-5: sk-**** (접두사만 남겨 어떤 서비스 키였는지는 알 수 있게)
      const prefix = /^(sk-ant-|sk-proj-|sk-|gh[pousr]_|github_pat_|AKIA|ASIA|AIza|xox[abprs]-|(?:sk|rk)_(?:live|test)_|eyJ)/.exec(d.text)?.[0] ?? '';
      return `${prefix}****`;
    }
    case 'name':
      return map.tokenFor('name', d.text, '이름');
    case 'address':
      return map.tokenFor('address', d.text, '주소');
    case 'school':
      return map.tokenFor('school', d.text, '학교');
    case 'company':
      return map.tokenFor('company', d.text, '회사');
    case 'birthdate':
      // 2003년 5월 12일 → ****년 *월 **일 (형식은 남기고 숫자만 가림)
      return d.text.replace(/\d/g, '*');
    default:
      return map.tokenFor(d.type, d.text, '개인정보'); // TODO: 종류별 마스킹 규칙 추가
  }
}

/** 일반화를 제공하지 않는 종류는 null */
export function generalize(d: Detection, map: ReplacementMap): string | null {
  switch (d.type) {
    case 'phone': return '[전화번호]';
    case 'email': return '[이메일]';
    case 'name': return map.tokenFor('name', d.text, '이름');
    case 'rrn': return ageBandFromRrn(d.text);
    case 'vehicle': return '[차량번호]';
    case 'apiKey': return '[API_KEY]';
    // L2: 모델은 주소의 도로명·번지부터 잡는다. 앞의 시·구는 원문에 남아 "성남시 수정구 [상세주소]" 가 된다
    case 'address': return '[상세주소]';
    case 'school': return schoolLevel(d.text);
    case 'company': return '[회사]';
    case 'birthdate': return birthBand(d.text);
    case 'card':
    case 'account':
    case 'passport':
      return null;
    default:
      return null;
  }
}

/** 학교급으로 일반화: 가천대학교 → [대학교], 진명여고 → [고등학교] */
function schoolLevel(name: string): string {
  if (/유치원|어린이집/.test(name)) return '[유치원]';
  if (/초등학교|초$/.test(name)) return '[초등학교]';
  if (/중학교|중$/.test(name)) return '[중학교]';
  if (/고등학교|고$/.test(name)) return '[고등학교]';
  if (/대학교|대학|대$|공대$|카이스트|KAIST/i.test(name)) return '[대학교]';
  return '[학교]';
}

/** 생년월일 → 연령대. 연도가 없으면(생일 3월 14일, 0915) [생일] */
function birthBand(text: string): string {
  const full = /(19|20)\d{2}/.exec(text.replace(/\s/g, ''));
  let year: number | null = full ? Number(full[0]) : null;
  if (year === null) {
    const short = /^(\d{2})(?:년|\.)/.exec(text.trim());
    if (short) {
      const yy = Number(short[1]);
      year = yy <= new Date().getFullYear() % 100 ? 2000 + yy : 1900 + yy;
    }
  }
  return year === null ? '[생일]' : ageBand(year);
}

function ageBand(year: number): string {
  const age = new Date().getFullYear() - year;
  const decade = Math.floor(age / 10) * 10;
  const part = age % 10 < 4 ? '초반' : age % 10 < 7 ? '중반' : '후반';
  return `${decade}대 ${part}`;
}

function ageBandFromRrn(rrn: string): string {
  const yy = Number(rrn.slice(0, 2));
  const g = Number(rrn.replace(/\D/g, '')[6]);
  return ageBand(([1, 2, 5, 6].includes(g) ? 1900 : 2000) + yy);
}

/** 사용자가 고른 선택을 원문에 적용 (뒤쪽부터) */
export function applyChoices(
  text: string,
  items: { detection: Detection; choice: Choice }[],
  map: ReplacementMap,
): string {
  let out = text;
  for (const { detection: d, choice } of [...items].sort((a, b) => b.detection.start - a.detection.start)) {
    if (choice === 'keep') continue;
    const rep = choice === 'mask' ? mask(d, map) : generalize(d, map) ?? mask(d, map);
    out = out.slice(0, d.start) + rep + out.slice(d.end);
  }
  return out;
}
