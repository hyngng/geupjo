// 감지 구간의 미처리/처리 상태를 입력창 위의 닫힌 shadow 레이어로 그린다.
// 같은 민감 항목의 사각형 DOM을 재사용하므로 빨강↔초록 전환은 현재 프레임에서 이어진다.

import { readEditorText } from '../../src/adapters/editor';
import { createContentEditableRange } from '../../src/adapters/editor-write';
import type { Detection } from '../../src/shared/types';

export interface HighlightItem {
  key: string; // 기준 텍스트의 탐지 키. 변환 후에도 표시 요소를 재사용한다.
  detection: Detection; // 현재 화면 텍스트 좌표
  processed: boolean;
}

interface Rect { x: number; y: number; width: number; height: number }
interface MeasuredRect extends Rect { key: string; processed: boolean }
interface Bounds { left: number; top: number; right: number; bottom: number }
interface ClipState {
  element: HTMLDivElement;
  marks: Map<string, HTMLDivElement[]>;
  resizeObserver: ResizeObserver;
  inputListener: EventListener;
}
interface HighlightState {
  text: string;
  items: HighlightItem[];
}

let host: HTMLDivElement | null = null;
let root: ShadowRoot | null = null;
let activeTheme: 'light' | 'dark' = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
export function setHighlightTheme(theme: 'light' | 'dark') {
  activeTheme = theme;
  if (host) host.dataset.theme = activeTheme;
}

function getRoot(): ShadowRoot {
  if (root) return root;
  host = document.createElement('div');
  host.style.all = 'initial';
  host.dataset.theme = activeTheme;
  document.documentElement.appendChild(host);
  root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    .clip { position:fixed; overflow:hidden; pointer-events:none; z-index:2147483643; }
    .mark {
      position:absolute; box-sizing:border-box; overflow:hidden;
      background-color:rgba(183,90,75,.38); box-shadow:inset 0 -2px #b75a4b;
      transition:left .28s cubic-bezier(.2,.8,.2,1),top .28s cubic-bezier(.2,.8,.2,1),
        width .28s cubic-bezier(.2,.8,.2,1),height .28s cubic-bezier(.2,.8,.2,1),
        background-color .28s cubic-bezier(.2,.8,.2,1),box-shadow .28s cubic-bezier(.2,.8,.2,1);
    }
    .mark.processed { background-color:rgba(79,128,93,.42); box-shadow:inset 0 -2px #4f805d; }
    :host([data-theme="dark"]) .mark { background-color:rgba(183,90,75,.38); box-shadow:inset 0 -2px #c67566; }
    :host([data-theme="dark"]) .mark.processed { background-color:rgba(90,137,103,.42); box-shadow:inset 0 -2px #5a8967; }
    @media (prefers-reduced-motion: reduce) {
      .mark { transition:none !important; }
    }
  `;
  root.appendChild(style);
  return root;
}

function measureTextControl(input: HTMLTextAreaElement | HTMLInputElement, items: HighlightItem[]): MeasuredRect[] {
  const ranges = items
    .map(({ key, detection, processed }) => ({
      key, processed,
      start: Math.max(0, Math.min(detection.start, input.value.length)),
      end: Math.max(0, Math.min(detection.end, input.value.length)),
    }))
    .filter((range) => range.end > range.start)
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

  const markers: { marker: HTMLElement; key: string; processed: boolean }[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    mirror.append(document.createTextNode(input.value.slice(cursor, range.start)));
    const marker = document.createElement('span');
    marker.textContent = input.value.slice(range.start, range.end);
    mirror.append(marker);
    markers.push({ marker, key: range.key, processed: range.processed });
    cursor = range.end;
  }
  mirror.append(document.createTextNode(input.value.slice(cursor)));
  document.documentElement.appendChild(mirror);
  const measured = markers.flatMap(({ marker, key, processed }) =>
    [...marker.getClientRects()].map((r) => ({
      key, processed, x: r.left - rect.left, y: r.top - rect.top, width: r.width, height: r.height,
    })),
  ).filter((r) => r.width > 0 && r.height > 0);
  mirror.remove();
  return measured;
}

function measureContentEditable(input: HTMLElement, items: HighlightItem[]): MeasuredRect[] {
  const rect = input.getBoundingClientRect();
  return items.flatMap(({ key, detection, processed }) => {
    // Detection offsets come from innerText, which inserts line breaks between block nodes.
    // Use the same mapper as range writes so a paragraph boundary cannot shift later marks.
    const range = createContentEditableRange(input, detection.start, detection.end);
    if (!range) return [];
    return [...range.getClientRects()].map((r) => ({
      key, processed, x: r.left - rect.left, y: r.top - rect.top, width: r.width, height: r.height,
    })).filter((r) => r.width > 0 && r.height > 0);
  });
}

function measure(input: HTMLElement, items: HighlightItem[]): MeasuredRect[] {
  if (input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement) return measureTextControl(input, items);
  if (input.isContentEditable) return measureContentEditable(input, items);
  return [];
}

/** Fixed shadow overlays do not inherit clipping from the editor's DOM ancestors. Rebuild the
 * editor's visible viewport by intersecting its box with every scrolling/clipping ancestor. */
function visibleEditorBounds(input: HTMLElement, editor: DOMRect): Bounds {
  const bounds: Bounds = {
    left: Math.max(0, editor.left), top: Math.max(0, editor.top),
    right: Math.min(innerWidth, editor.right), bottom: Math.min(innerHeight, editor.bottom),
  };
  for (let ancestor = input.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    const clipsX = !['visible', 'unset', 'initial'].includes(style.overflowX);
    const clipsY = !['visible', 'unset', 'initial'].includes(style.overflowY);
    if (!clipsX && !clipsY) continue;
    const rect = ancestor.getBoundingClientRect();
    const scaleX = ancestor.offsetWidth ? rect.width / ancestor.offsetWidth : 1;
    const scaleY = ancestor.offsetHeight ? rect.height / ancestor.offsetHeight : 1;
    const left = rect.left + ancestor.clientLeft * scaleX;
    const top = rect.top + ancestor.clientTop * scaleY;
    if (clipsX) {
      bounds.left = Math.max(bounds.left, left);
      bounds.right = Math.min(bounds.right, left + ancestor.clientWidth * scaleX);
    }
    if (clipsY) {
      bounds.top = Math.max(bounds.top, top);
      bounds.bottom = Math.min(bounds.bottom, top + ancestor.clientHeight * scaleY);
    }
  }
  return bounds;
}

const clips = new Map<HTMLElement, ClipState>();
const highlights = new Map<HTMLElement, HighlightState>();
let repaintFrame = 0;

function clearTextHighlight(input: HTMLElement) {
  const clip = clips.get(input);
  if (clip) {
    clip.resizeObserver.disconnect();
    input.removeEventListener('input', clip.inputListener);
    clip.element.remove();
    clips.delete(input);
  }
  highlights.delete(input);
}

function ensureClip(input: HTMLElement): ClipState {
  const existing = clips.get(input);
  if (existing) return existing;
  const element = document.createElement('div');
  element.className = 'clip';
  const inputListener: EventListener = (event) => {
    // 확장의 합성 입력은 변환 중인 빨강 표시를 보존한다. 실제 사용자의 입력은 이전 좌표를 즉시 버린다.
    if (event.isTrusted) clearTextHighlight(input);
  };
  const state: ClipState = {
    element, marks: new Map(), inputListener,
    resizeObserver: new ResizeObserver(scheduleRepaint),
  };
  input.addEventListener('input', inputListener);
  state.resizeObserver.observe(input);
  clips.set(input, state);
  getRoot().appendChild(element);
  return state;
}

function paint(input: HTMLElement) {
  const state = highlights.get(input);
  if (!state) return;
  if (!input.isConnected) { clearTextHighlight(input); return; }
  if (readEditorText(input) !== state.text) return; // 변환 직후에는 기존 표시를 보존해 새 상태로 이어 붙인다.
  if (input.isContentEditable && document.activeElement !== input && !input.contains(document.activeElement)) {
    clearTextHighlight(input);
    return;
  }

  const clip = ensureClip(input);
  const rect = input.getBoundingClientRect();
  const visible = visibleEditorBounds(input, rect);
  if (visible.right <= visible.left || visible.bottom <= visible.top) {
    clip.element.style.display = 'none';
    return;
  }
  clip.element.style.display = 'block';
  Object.assign(clip.element.style, {
    left: `${visible.left}px`, top: `${visible.top}px`, width: `${visible.right - visible.left}px`, height: `${visible.bottom - visible.top}px`,
    borderRadius: getComputedStyle(input).borderRadius,
  });

  const measured = measure(input, state.items).flatMap((r) => {
    // The overlay lives outside host clipping, so intersect each text rect with the actual
    // visible portion of the editor, not only the editor's potentially offscreen full box.
    const left = Math.max(visible.left, rect.left + r.x);
    const top = Math.max(visible.top, rect.top + r.y);
    const right = Math.min(visible.right, rect.left + r.x + r.width);
    const bottom = Math.min(visible.bottom, rect.top + r.y + r.height);
    return right > left && bottom > top
      ? [{ ...r, x: left - visible.left, y: top - visible.top, width: right - left, height: bottom - top }]
      : [];
  });
  const grouped = new Map<string, MeasuredRect[]>();
  for (const item of measured) {
    const list = grouped.get(item.key) ?? [];
    list.push(item);
    grouped.set(item.key, list);
  }

  for (const [key, marks] of clip.marks) {
    if (grouped.has(key)) continue;
    marks.forEach((mark) => mark.remove());
    clip.marks.delete(key);
  }
  for (const [key, rects] of grouped) {
    const marks = clip.marks.get(key) ?? [];
    while (marks.length > rects.length) marks.pop()?.remove();
    while (marks.length < rects.length) {
      const mark = document.createElement('div');
      mark.className = 'mark';
      marks.push(mark);
      clip.element.appendChild(mark);
    }
    rects.forEach((r, index) => {
      const mark = marks[index]!;
      mark.classList.toggle('processed', r.processed);
      Object.assign(mark.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
    });
    clip.marks.set(key, marks);
  }
}

function repaintAll() {
  repaintFrame = 0;
  for (const input of [...highlights.keys()]) paint(input);
}

function scheduleRepaint() {
  if (repaintFrame) return;
  repaintFrame = requestAnimationFrame(repaintAll);
}

/** 스크롤·화면 크기 변경 뒤 사각형 위치를 다시 잰다. */
window.addEventListener('scroll', scheduleRepaint, true);
window.addEventListener('resize', scheduleRepaint);

export function clearHighlights() {
  for (const input of [...highlights.keys()]) clearTextHighlight(input);
}

export function renderHighlights(input: HTMLElement, items: HighlightItem[]) {
  if (!items.length) { clearTextHighlight(input); return; }
  highlights.set(input, { text: readEditorText(input), items: [...items] });
  paint(input);
}
