// 설계 문서 5-6: CSS Custom Highlight API 로 밑줄 표시
// 사이트 DOM 을 바꾸지 않고 글자 범위에만 스타일을 입힌다.
// contenteditable 에서만 동작. textarea 는 배지(ui.ts)로 대신한다.

import type { Detection } from '../../src/shared/types';
import { alignOffsets } from '../../src/shared/textMap';

const HIGH = 'pg-pii-high';
const REVIEW = 'pg-pii-review';
let styleInjected = false;

function injectStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const style = document.createElement('style');
  // 색만으로 구분하지 않도록 밑줄 모양(실선/점선)도 다르게
  style.textContent = `
    ::highlight(${HIGH}) { text-decoration: underline wavy #d93025; text-decoration-thickness: 2px; }
    ::highlight(${REVIEW}) { text-decoration: underline dotted #f29900; text-decoration-thickness: 2px; }
  `;
  document.head.appendChild(style);
}

/** 입력창의 텍스트 노드와, 그 노드들을 이어 붙인 문자열 */
function textNodes(root: HTMLElement): { nodes: Text[]; starts: number[]; raw: string } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const starts: number[] = [];
  let raw = '';
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push(n as Text);
    starts.push(raw.length);
    raw += n.textContent ?? '';
  }
  return { nodes, starts, raw };
}

/** raw 위치 → (텍스트 노드, 노드 안 위치). 끝 위치(isEnd)는 앞 노드의 끝에 붙인다 */
function locate(nodes: Text[], starts: number[], pos: number, isEnd: boolean): [Text, number] | null {
  for (let k = 0; k < nodes.length; k++) {
    const len = nodes[k]!.length;
    const s = starts[k]!;
    if (isEnd ? pos <= s + len : pos < s + len) return [nodes[k]!, pos - s];
  }
  return null;
}

/** 탐지 위치(innerText 기준) → 텍스트 노드 Range */
function toRange(t: ReturnType<typeof textNodes>, map: number[], start: number, end: number): Range | null {
  const a = map[start];
  const b = map[end];
  if (a === undefined || b === undefined || b <= a) return null;
  const s = locate(t.nodes, t.starts, a, false);
  const e = locate(t.nodes, t.starts, b, true);
  if (!s || !e) return null;
  const range = document.createRange();
  range.setStart(s[0], s[1]);
  range.setEnd(e[0], e[1]);
  return range;
}

export function renderHighlights(input: HTMLElement, detections: Detection[], text: string) {
  if (!('highlights' in CSS) || !input.isContentEditable) return;
  injectStyle();
  const high: Range[] = [];
  const review: Range[] = [];
  // 탐지 위치는 innerText(text) 기준 → 텍스트 노드 위치로 바꾸는 표를 한 번 만든다
  const t = textNodes(input);
  const map = alignOffsets(text, t.raw);
  for (const d of detections) {
    const r = toRange(t, map, d.start, d.end);
    if (!r) continue;
    (d.score >= 0.8 ? high : review).push(r);
  }
  CSS.highlights.set(HIGH, new Highlight(...high));
  CSS.highlights.set(REVIEW, new Highlight(...review));
}
