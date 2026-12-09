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
    case 'card':
    case 'account':
    case 'passport':
      return null;
    default:
      return null; // TODO: 주소(구→시→도), 생년월일(연령대), 소속(업종·학교급)
  }
}

function ageBandFromRrn(rrn: string): string {
  const yy = Number(rrn.slice(0, 2));
  const g = Number(rrn.replace(/\D/g, '')[6]);
  const year = ([1, 2, 5, 6].includes(g) ? 1900 : 2000) + yy;
  const age = new Date().getFullYear() - year;
  const decade = Math.floor(age / 10) * 10;
  const part = age % 10 < 4 ? '초반' : age % 10 < 7 ? '중반' : '후반';
  return `${decade}대 ${part}`;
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
