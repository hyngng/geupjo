// 설계 문서 5-6: CSS Custom Highlight API 로 밑줄 표시
// 사이트 DOM 을 바꾸지 않고 글자 범위에만 스타일을 입힌다.
// contenteditable 에서만 동작. textarea·input 은 배지(ui.ts)로 대신한다.

import type { Detection } from '../../src/shared/types';

const HIGH = 'pg-pii-high';
const REVIEW = 'pg-pii-review';
let styleInjected = false;

function injectStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const style = document.createElement('style');
  // 반투명한 빨간 배경과 선명한 하단 표시로 감지 항목을 강조한다.
  style.textContent = `
    ::highlight(${HIGH}), ::highlight(${REVIEW}) {
      background-color: rgba(217, 48, 37, .5);
      text-decoration-line: underline;
      text-decoration-style: solid;
      text-decoration-color: #d93025;
      text-decoration-thickness: 2px;
      text-underline-offset: 2px;
    }
  `;
  document.head.appendChild(style);
}

/** 전체 텍스트 기준 위치(start, end)를 텍스트 노드 Range 로 바꾼다 */
function toRange(root: HTMLElement, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let pos = 0;
  let startSet = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.textContent?.length ?? 0;
    if (!startSet && start <= pos + len) { range.setStart(node, start - pos); startSet = true; }
    if (startSet && end <= pos + len) { range.setEnd(node, end - pos); return range; }
    pos += len;
  }
  return null;
}

export function clearHighlights() {
  if (!('highlights' in CSS)) return;
  CSS.highlights.delete(HIGH);
  CSS.highlights.delete(REVIEW);
}

export function renderHighlights(input: HTMLElement, detections: Detection[]) {
  if (!('highlights' in CSS)) return;

  // Highlight 는 문서 전체에 하나만 있을 수 있어, 지금 보고 있는 편집기에만 칠한다.
  const active = document.activeElement;
  if (!input.isContentEditable || (active !== input && !input.contains(active))) {
    clearHighlights();
    return;
  }

  injectStyle();
  const high: Range[] = [];
  const review: Range[] = [];
  for (const d of detections) {
    const r = toRange(input, d.start, d.end);
    if (!r) continue;
    (d.score >= 0.8 ? high : review).push(r);
  }
  // TODO: innerText 와 텍스트 노드 길이가 다를 수 있음(줄바꿈 등) → 사이트별 검증 필요
  CSS.highlights.set(HIGH, new Highlight(...high));
  CSS.highlights.set(REVIEW, new Highlight(...review));
}
