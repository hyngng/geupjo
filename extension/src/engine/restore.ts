// AI 답변 속 치환어를 원래 단어로 되돌리기 (사용자 화면에서만)
// [이름1] 로 보내면 AI 도 답변에 [이름1] 이라고 쓴다 → 내 화면에서는 김민준 으로 보여 준다.
// 원래 단어는 탭 메모리에만 있고 어디로도 보내지 않는다.

export interface Restored {
  text: string;
  /** 바뀐 결과 text 안에서 되돌린 단어의 위치 */
  ranges: [number, number][];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 표(치환어 → 원래 단어)로 글을 되돌리는 함수를 만든다.
 * AI 가 [이름1] 을 [이름 1] 처럼 띄어 쓰는 경우도 받아 준다.
 */
export function makeRestorer(table: Map<string, string>): (text: string) => Restored | null {
  if (table.size === 0) return () => null;
  const lookup = new Map<string, string>();
  const parts: string[] = [];
  // 긴 것부터: [이름12] 가 [이름1] 보다 먼저 맞도록
  for (const rep of [...table.keys()].sort((a, b) => b.length - a.length)) {
    lookup.set(norm(rep), table.get(rep)!);
    const token = /^\[(.+?)(\d+)\]$/.exec(rep);
    parts.push(token ? `\\[\\s*${escape(token[1]!)}\\s*${token[2]}\\s*\\]` : escape(rep));
  }
  const re = new RegExp(parts.join('|'), 'g');

  return (text: string) => {
    re.lastIndex = 0;
    if (!re.test(text)) return null;
    re.lastIndex = 0;
    const ranges: [number, number][] = [];
    let out = '';
    let last = 0;
    for (const m of text.matchAll(re)) {
      const orig = lookup.get(norm(m[0]));
      if (orig === undefined) continue;
      out += text.slice(last, m.index) ;
      ranges.push([out.length, out.length + orig.length]);
      out += orig;
      last = m.index! + m[0].length;
    }
    if (ranges.length === 0) return null;
    return { text: out + text.slice(last), ranges };
  };
}

/** [이름 1] → [이름1] */
function norm(s: string): string {
  return s.startsWith('[') ? s.replace(/\s+/g, '') : s;
}
