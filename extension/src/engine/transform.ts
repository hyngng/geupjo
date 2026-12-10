// 설계 문서 5-5 치환기
// - 같은 값은 같은 치환어 ([이름1], [이름2] ...)
// - 맵은 메모리에만 두고 저장하지 않는다
// - 뒤쪽 구간부터 바꿔서 위치가 어긋나지 않게 한다

import type { Detection, PiiType } from '../shared/types';

export type Choice = 'mask' | 'generalize' | 'keep';

export class ReplacementMap {
  private map = new Map<string, string>();
  private counters = new Map<PiiType, number>();
  /** 실제로 보낸 치환어 → 원래 단어들. AI 답변에서 원래 단어로 되돌릴 때 쓴다 (메모리에만) */
  private sent = new Map<string, Set<string>>();

  /** 전송에 쓴 치환을 기록 */
  record(replacement: string, original: string) {
    const set = this.sent.get(replacement) ?? new Set<string>();
    set.add(original);
    this.sent.set(replacement, set);
  }

  /**
   * 되돌릴 수 있는 치환어 → 원래 단어.
   * 하나의 원래 단어로만 쓰였고(김** 이 김민준·김정호 둘이면 제외), 글 속에서 치환어임이 분명한 것
   * ([...] 기호이거나 * 가 들어간 것)만. 그래야 AI 답변의 평범한 글자를 잘못 바꾸지 않는다.
   */
  restorable(): Map<string, string> {
    const out = new Map<string, string>();
    for (const [rep, origs] of this.sent) {
      if (origs.size !== 1 || rep.length < 2) continue;
      if (!/^\[.+\]$/.test(rep) && !rep.includes('*')) continue;
      out.set(rep, [...origs][0]!);
    }
    return out;
  }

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

  /** 미리보기용 복사본: 확인 창에서 결과를 보여 줄 때 실제 번호를 소모하지 않는다 */
  clone(): ReplacementMap {
    const c = new ReplacementMap();
    c.map = new Map(this.map);
    c.counters = new Map(this.counters);
    c.sent = new Map([...this.sent].map(([k, v]) => [k, new Set(v)]));
    return c;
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
      return maskName(d.text);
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

/**
 * 이름 마스킹: 성(첫 글자)만 남기고 나머지는 * (홍길동 → 홍**, 김수 → 김*)
 * 일반화([이름1])와 달리 "누군가의 이름"이라는 느낌은 남기되 특정은 못 하게 한다.
 * 띄어쓰기는 그대로 둔다 (John Smith → J*** *****)
 */
function maskName(name: string): string {
  const first = name.charAt(0);
  return first + name.slice(1).replace(/\S/g, '*');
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

/** 하나의 선택이 만드는 치환어. 그대로 두면 null. 일반화가 없는 종류는 마스킹으로 */
export function replacementFor(d: Detection, choice: Choice, map: ReplacementMap): string | null {
  if (choice === 'keep') return null;
  return choice === 'mask' ? mask(d, map) : generalize(d, map) ?? mask(d, map);
}

type Item = { detection: Detection; choice: Choice };

/**
 * 치환어를 글에 나오는 순서대로 만든다 → 앞에 나온 이름이 [이름1].
 * (예전에는 뒤에서부터 만들어서 마지막 이름이 [이름1]이 됐다)
 * 결과는 items 와 같은 순서.
 */
function replacements(items: Item[], map: ReplacementMap): (string | null)[] {
  const out: (string | null)[] = new Array(items.length).fill(null);
  items
    .map((it, i) => ({ it, i }))
    .sort((a, b) => a.it.detection.start - b.it.detection.start)
    .forEach(({ it, i }) => { out[i] = replacementFor(it.detection, it.choice, map); });
  return out;
}

/** 확인 창 미리보기: 실제 맵은 건드리지 않고, 지금 고른 선택으로 바뀔 모습을 돌려준다 */
export function previewChoices(items: Item[], map: ReplacementMap): (string | null)[] {
  return replacements(items, map.clone());
}

/** 사용자가 고른 선택을 원문에 적용. 치환어는 앞에서부터 만들고, 바꾸기는 뒤쪽부터 (위치 어긋남 방지) */
export function applyChoices(text: string, items: Item[], map: ReplacementMap): string {
  const reps = replacements(items, map);
  items.forEach((it, i) => { const rep = reps[i]; if (rep != null) map.record(rep, it.detection.text); });
  let out = text;
  items
    .map((it, i) => ({ d: it.detection, rep: reps[i] ?? null }))
    .sort((a, b) => b.d.start - a.d.start)
    .forEach(({ d, rep }) => { if (rep !== null) out = out.slice(0, d.start) + rep + out.slice(d.end); });
  return out;
}
