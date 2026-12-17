// 감지 구간의 미처리/처리 상태를 입력창 위의 닫힌 shadow 레이어로 그린다.
// 같은 민감 항목의 사각형 DOM을 재사용하므로 빨강↔초록 전환은 현재 프레임에서 이어진다.

import { readEditorText } from '../../src/adapters/editor';
import { createContentEditableRange, isExtensionEditorWrite } from '../../src/adapters/editor-write';
import { getVisibleEditorBounds } from '../../src/adapters/visibleBounds';
import type { Detection } from '../../src/shared/types';
import { highlightIsCurrent } from './highlightState';

export interface HighlightItem {
  key: string; // 기준 텍스트의 탐지 키. 변환 후에도 표시 요소를 재사용한다.
  detection: Detection; // 현재 화면 텍스트 좌표
  processed: boolean;
}

interface Rect { x: number; y: number; width: number; height: number }
interface MeasuredRect extends Rect { key: string; processed: boolean }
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
      transition:background-color .28s cubic-bezier(.2,.8,.2,1),box-shadow .28s cubic-bezier(.2,.8,.2,1);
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
  const inputListener: EventListener = () => {
    // 확장이 쓰는 중에만 전환 표시를 보존한다. 사용자 입력과 사이트가 일으킨 변경은 모두 이전 좌표를 버린다.
    if (!isExtensionEditorWrite(input)) clearTextHighlight(input);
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
  if (!highlightIsCurrent(input.isConnected, state.text, readEditorText(input))) {
    // 표시 좌표는 측정 당시 텍스트에만 유효하다. 텍스트가 바뀌면 새 상태가 그려지기 전까지 남기지 않는다.
    clearTextHighlight(input);
    return;
  }
  if (input.isContentEditable && document.activeElement !== input && !input.contains(document.activeElement)) {
    clearTextHighlight(input);
    return;
  }

  const clip = ensureClip(input);
  const rect = input.getBoundingClientRect();
  const visible = getVisibleEditorBounds(input, rect);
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

/** 표시 대상 편집기의 텍스트가 바뀌거나 사라지면(사이트가 값을 비우는 경우 포함) 오래된 표시를 즉시 걷는다. */
const textObserver = new MutationObserver(() => {
  if (!highlights.size) return;
  for (const [input, state] of [...highlights]) {
    if (!highlightIsCurrent(input.isConnected, state.text, readEditorText(input))) clearTextHighlight(input);
  }
});
textObserver.observe(document.documentElement, { childList: true, subtree: true, characterData: true });

/** 스크롤·화면 크기 변경 뒤 사각형 위치를 다시 잰다. */
window.addEventListener('scroll', scheduleRepaint, true);
window.addEventListener('resize', scheduleRepaint);

export function clearHighlight(input: HTMLElement) {
  clearTextHighlight(input);
}

export function clearHighlights() {
  for (const input of [...highlights.keys()]) clearTextHighlight(input);
}

export function renderHighlights(input: HTMLElement, items: HighlightItem[]) {
  if (!items.length) { clearTextHighlight(input); return; }
  highlights.set(input, { text: readEditorText(input), items: [...items] });
  paint(input);
}
