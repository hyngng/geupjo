// 설계 문서 5-6: 감지 구간 강조
// 사이트 DOM을 바꾸지 않고 글자 범위에만 스타일을 입힌다.
// contenteditable은 CSS Custom Highlight API, textarea·input은 닫힌 shadow 안의 사각형 레이어를 쓴다.
// 두 방식의 배경색은 같다 (빨강 50%).

import type { Detection } from '../../src/shared/types';

const HIGH = 'pg-pii-high';
const REVIEW = 'pg-pii-review';
const BACKGROUND = 'rgba(217, 48, 37, .5)';
let styleInjected = false;

function injectStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    ::highlight(${HIGH}), ::highlight(${REVIEW}) {
      background-color: ${BACKGROUND};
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

function clearCssHighlights() {
  if (!('highlights' in CSS)) return;
  CSS.highlights.delete(HIGH);
  CSS.highlights.delete(REVIEW);
}

// textarea·input의 글자 위치는 텍스트 노드가 없어 Highlight API로 잡을 수 없다.
// 같은 글꼴·여백의 보이지 않는 복제본에 감지 구간을 표시해 사각형을 측정한다.
let host: HTMLDivElement | null = null;
let root: ShadowRoot | null = null;

function getRoot(): ShadowRoot {
  if (root) return root;
  host = document.createElement('div');
  host.style.all = 'initial';
  document.documentElement.appendChild(host);
  root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    .clip { position:fixed; overflow:hidden; pointer-events:none; z-index:2147483643; }
    .mark { position:absolute; background:${BACKGROUND}; }
  `;
  root.appendChild(style);
  return root;
}

interface TextHighlight {
  text: string;
  detections: Detection[];
}
const clips = new Map<HTMLElement, HTMLDivElement>();
const highlights = new Map<HTMLElement, TextHighlight>();

function clearTextHighlight(input: HTMLElement) {
  clips.get(input)?.remove();
  clips.delete(input);
  highlights.delete(input);
}

interface Rect { x: number; y: number; width: number; height: number }

/** 복제본으로 감지 구간의 화면 사각형을 잰다. 여러 줄이면 줄마다 하나씩 돌려준다. */
function measure(input: HTMLTextAreaElement | HTMLInputElement, detections: Detection[]): Rect[] {
  const ranges = [...detections]
    .map((d) => ({ start: Math.max(0, Math.min(d.start, input.value.length)), end: Math.max(0, Math.min(d.end, input.value.length)) }))
    .filter((d) => d.end > d.start)
    .sort((a, b) => a.start - b.start);
  if (!ranges.length) return [];

  const rect = input.getBoundingClientRect();
  const style = getComputedStyle(input);
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed', visibility: 'hidden',
    left: `${rect.left - input.scrollLeft}px`, top: `${rect.top - input.scrollTop}px`,
    width: `${input.offsetWidth}px`, boxSizing: 'border-box',
    padding: style.padding, border: style.border,
    font: style.font, letterSpacing: style.letterSpacing, lineHeight: style.lineHeight,
    color: style.color, textAlign: style.textAlign, textIndent: style.textIndent,
    whiteSpace: input instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre',
    overflowWrap: 'break-word', wordBreak: style.wordBreak, direction: style.direction, tabSize: style.tabSize,
  });

  const markers: HTMLElement[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    mirror.append(document.createTextNode(input.value.slice(cursor, range.start)));
    const marker = document.createElement('span');
    marker.textContent = input.value.slice(range.start, range.end);
    mirror.append(marker);
    markers.push(marker);
    cursor = range.end;
  }
  mirror.append(document.createTextNode(input.value.slice(cursor)));
  document.documentElement.appendChild(mirror);
  const rects = markers.flatMap((marker) =>
    [...marker.getClientRects()].map((r) => ({
      x: r.left - rect.left, y: r.top - rect.top, width: r.width, height: r.height,
    })),
  ).filter((r) => r.width > 0 && r.height > 0);
  mirror.remove();
  return rects;
}

function paint(input: HTMLElement) {
  const state = highlights.get(input);
  if (!state || !(input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement)) return;
  if (!input.isConnected) { clearTextHighlight(input); return; }
  if (input.value !== state.text) return; // 사용자가 그 사이에 직접 고친 글자에는 표시하지 않는다

  let clip = clips.get(input);
  if (!clip) {
    clip = document.createElement('div'); clip.className = 'clip';
    clips.set(input, clip);
    getRoot().appendChild(clip);
  }
  const rect = input.getBoundingClientRect();
  Object.assign(clip.style, {
    left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
  });
  clip.replaceChildren();
  for (const r of measure(input, state.detections)) {
    const mark = document.createElement('div'); mark.className = 'mark';
    Object.assign(mark.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
    clip.appendChild(mark);
  }
}

let repaintFrame = 0;
function repaintAll() {
  repaintFrame = 0;
  for (const input of [...highlights.keys()]) paint(input);
}
/** 스크롤·화면 크기 변경 뒤 사각형을 다시 잰다. textarea 내부 스크롤도 capture로 잡는다. */
const scheduleRepaint = () => {
  if (!repaintFrame) repaintFrame = requestAnimationFrame(repaintAll);
};
window.addEventListener('scroll', scheduleRepaint, true);
window.addEventListener('resize', scheduleRepaint);

export function clearHighlights() {
  clearCssHighlights();
  for (const input of [...highlights.keys()]) clearTextHighlight(input);
}

export function renderHighlights(input: HTMLElement, detections: Detection[]) {
  if (input.isContentEditable) {
    clearTextHighlight(input);
    if (!('highlights' in CSS)) return;

    // Highlight 는 문서 전체에 하나만 있을 수 있어, 지금 보고 있는 편집기에만 칠한다.
    const active = document.activeElement;
    if (active !== input && !input.contains(active)) {
      clearCssHighlights();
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
    return;
  }

  clearCssHighlights();
  if (!detections.length) { clearTextHighlight(input); return; }
  const value = input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement ? input.value : '';
  highlights.set(input, { text: value, detections: [...detections] });
  paint(input);
}
