// 입력창 글자 위치 맞추기
// 탐지는 innerText 기준 위치로 하고, 밑줄은 텍스트 노드에 긋는다. 둘은 길이가 다를 수 있다.
//  - 문단(<p>)·줄바꿈(<br>) 사이에 innerText 는 '\n' 을 넣지만 텍스트 노드에는 없다
//  - 텍스트 노드의 연속 공백, 제로폭 문자는 innerText 에서 줄거나 빠질 수 있다
// 그래서 줄마다 1~2자씩 밀려, 여러 줄을 붙여넣으면 밑줄이 엉뚱한 곳에 그어졌다.

const SPACE = /[\s ]/;
const INVISIBLE = /[​‌‍﻿]/;

function same(a: string, b: string): boolean {
  return a === b || (SPACE.test(a) && SPACE.test(b));
}

/**
 * innerText 위치 i → 텍스트 노드를 이어 붙인 문자열(raw)의 위치.
 * 돌려주는 배열 길이는 text.length + 1 (끝 위치까지).
 */
export function alignOffsets(text: string, raw: string): number[] {
  const map = new Array<number>(text.length + 1);
  let i = 0;
  let j = 0;
  while (i < text.length) {
    map[i] = j;
    const a = text[i]!;
    const b = raw[j];
    if (b !== undefined && same(a, b)) { i++; j++; }
    else if (a === '\n' || a === '\r') i++;                         // 문단·줄바꿈 때문에 innerText 에만 있는 글자
    else if (b !== undefined && (SPACE.test(b) || INVISIBLE.test(b))) j++; // raw 에만 있는 공백·제로폭
    else { i++; j++; }                                              // 예상 밖: 한 글자씩 같이 진행
  }
  map[text.length] = Math.min(j, raw.length);
  return map;
}
