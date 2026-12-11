// 설계 문서 5-6: 감지 구간 강조
// 사이트 DOM을 바꾸지 않고 글자 범위에만 스타일을 입힌다.
// contenteditable은 CSS Custom Highlight API, textarea·input은 닫힌 shadow 안의 사각형 레이어를 쓴다.
// 표시는 밑줄: 확실(0.8 이상)은 빨간 물결, 확인 필요는 주황 점선, 마스킹·일반화로 처리한 곳은 초록 실선.
// 색만으로 구분하지 않도록 모양도 다르게.

import type { Detection } from '../../src/shared/types';
import { alignOffsets } from '../../src/shared/textMap';
import { readEditorText } from '../../src/adapters/editor';

const HIGH = 'pg-pii-high';
const REVIEW = 'pg-pii-review';
const PROCESSED = 'pg-pii-processed';
const HIGH_COLOR = '#d93025';
const REVIEW_COLOR = '#f29900';
const DONE_COLOR = '#188038';
let styleInjected = false;

function injectStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const style = document.createElement('style');
  style.textContent = `
    ::highlight(${HIGH}) { text-decoration: underline wavy ${HIGH_COLOR}; text-decoration-thickness: 2px; }
    ::highlight(${REVIEW}) { text-decoration: underline dotted ${REVIEW_COLOR}; text-decoration-thickness: 2px; }
    ::highlight(${PROCESSED}) { text-decoration: underline solid ${DONE_COLOR}; text-decoration-thickness: 2px; }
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

/**
 * 탐지 위치(innerText 기준)를 텍스트 노드 Range 로 바꾸는 함수를 만든다.
 * innerText 에는 문단(<p>) 사이 줄바꿈이 들어가 텍스트 노드 위치와 어긋나므로 대응표로 맞춘다.
 * (긴 글을 붙여 넣으면 문단마다 밑줄이 한 칸씩 밀리던 문제)
 */
export function rangeMapper(input: HTMLElement, text = readEditorText(input)) {
  const t = textNodes(input);
  const map = alignOffsets(text, t.raw);
  return (start: number, end: number): Range | null => {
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
  };
}

function clearCssHighlights() {
  if (!('highlights' in CSS)) return;
  CSS.highlights.delete(HIGH);
  CSS.highlights.delete(REVIEW);
  CSS.highlights.delete(PROCESSED);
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
    .mark { position:absolute; box-sizing:border-box; border-bottom:2px solid ${HIGH_COLOR}; }
    .mark.review { border-bottom:2px dotted ${REVIEW_COLOR}; }
    .mark.processed { border-bottom:2px solid ${DONE_COLOR}; }
  `;
  root.appendChild(style);
  return root;
}

interface TextHighlight {
  text: string;
  detections: Detection[];
  processed: Set<string>;
}
const clips = new Map<HTMLElement, HTMLDivElement>();
const highlights = new Map<HTMLElement, TextHighlight>();

function clearTextHighlight(input: HTMLElement) {
  clips.get(input)?.remove();
  clips.delete(input);
  highlights.delete(input);
}

type Mark = 'high' | 'review' | 'processed';
interface Rect { x: number; y: number; width: number; height: number; mark: Mark }

function rangeKey(d: Detection) { return `${d.type}:${d.start}:${d.end}`; }

/** 복제본으로 감지 구간의 화면 사각형을 잰다. 여러 줄이면 줄마다 하나씩 돌려준다. */
function measure(input: HTMLTextAreaElement | HTMLInputElement, detections: Detection[], processed: Set<string>): Rect[] {
  const ranges = [...detections]
    .map((d) => ({ start: Math.max(0, Math.min(d.start, input.value.length)), end: Math.max(0, Math.min(d.end, input.value.length)), mark: (processed.has(rangeKey(d)) ? 'processed' : d.score < 0.8 ? 'review' : 'high') as Mark }))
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

  const markers: { el: HTMLElement; mark: Mark }[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    mirror.append(document.createTextNode(input.value.slice(cursor, range.start)));
    const marker = document.createElement('span');
    marker.textContent = input.value.slice(range.start, range.end);
    mirror.append(marker);
    markers.push({ el: marker, mark: range.mark });
    cursor = range.end;
  }
  mirror.append(document.createTextNode(input.value.slice(cursor)));
  document.documentElement.appendChild(mirror);
  const rects = markers.flatMap((marker) =>
    [...marker.el.getClientRects()].map((r) => ({
      x: r.left - rect.left, y: r.top - rect.top, width: r.width, height: r.height, mark: marker.mark,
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
  for (const r of measure(input, state.detections, state.processed)) {
    const mark = document.createElement('div'); mark.className = r.mark === 'high' ? 'mark' : `mark ${r.mark}`;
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

/**
 * text: 탐지 위치의 기준 텍스트 (doc.text = innerText). 없으면 지금 입력창에서 읽는다
 * processedDetections: 마스킹·일반화로 이미 처리한 구간 (초록으로 표시)
 */
export function renderHighlights(input: HTMLElement, detections: Detection[], text?: string, processedDetections: Detection[] = []) {
  const processed = new Set(processedDetections.map(rangeKey));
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
    const done: Range[] = [];
    const toRange = rangeMapper(input, text);
    for (const d of detections) {
      const r = toRange(d.start, d.end);
      if (!r) continue;
      if (processed.has(rangeKey(d))) done.push(r);
      else (d.score >= 0.8 ? high : review).push(r);
    }
    CSS.highlights.set(HIGH, new Highlight(...high));
    CSS.highlights.set(REVIEW, new Highlight(...review));
    CSS.highlights.set(PROCESSED, new Highlight(...done));
    return;
  }

  clearCssHighlights();
  if (!detections.length) { clearTextHighlight(input); return; }
  const value = input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement ? input.value : '';
  highlights.set(input, { text: value, detections: [...detections], processed });
  paint(input);
}
