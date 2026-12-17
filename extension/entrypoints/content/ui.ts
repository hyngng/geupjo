// 입력창 모서리의 상태 뱃지, 선택 메뉴, 비모달 안내 UI.
// Shadow DOM(closed) 안에 그려 사이트 CSS·스크립트와 분리한다.
// 메뉴의 열림 상태는 이 모듈만 소유한다. 배지 클릭이 '바깥 클릭'으로 오판되지 않게 한다.

import { faCircleNotch } from '@fortawesome/free-solid-svg-icons';
import type { Detection } from '../../src/shared/types';
import { generalize, supportsGeneralization, type Choice, type InlineTransition } from '../../src/engine/transform';
import { composerRoot, queueEditorWrite, readEditorText } from '../../src/adapters/editor';
import { createContentEditableRange } from '../../src/adapters/editor-write';
import { getVisibleEditorBounds } from '../../src/adapters/visibleBounds';
import { createPillControl, setPillControlValue, syncPillControl } from '../../src/ui/segmentedControl';
import { applySweepEdits, sweepRanges, type SweepRange } from './sweep';
import { resolveCoverColor, type BackgroundLayer } from './inkColor';

const CHOICE_LABEL: Record<Choice, string> = { keep: '원문', mask: '마스킹', generalize: '일반화' };

const LABEL: Record<string, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};

let host: HTMLDivElement | null = null;
let root: ShadowRoot | null = null;
let activeTheme: 'light' | 'dark' = 'light';
let themeChoice: 'light' | 'dark' | 'system' = 'system';
const systemTheme = matchMedia('(prefers-color-scheme: dark)');
systemTheme.addEventListener('change', () => { if (themeChoice === 'system') setContentTheme('system'); });

export function setContentTheme(theme: 'light' | 'dark' | 'system') {
  themeChoice = theme;
  activeTheme = theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' : theme;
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
    .corner { position: fixed; z-index: 2147483646; display:flex; align-items:center; width:36px; height:36px; font: 15px/1.2 system-ui,sans-serif;
              padding:0; border:0; border-radius:999px; background:transparent; color:#202124; }
    .choice-surface { box-sizing:border-box; height:46px; display:flex; align-items:center; gap:2px; padding:4px;
                   border:1px solid #d5d7dc; border-radius:999px; background:#fff; color:#202127; box-shadow:0 4px 18px #0003; white-space:nowrap; }
    .corner-menu { position:absolute; left:40px; top:50%; transform:translateY(-50%); display:flex; align-items:center; gap:2px;
                   box-sizing:border-box; height:46px; max-width:0; padding:0; overflow:hidden; white-space:nowrap;
                   border:0 solid transparent; border-radius:999px; background:#fff; color:#202127; box-shadow:0 3px 12px #0002;
                   opacity:0; visibility:hidden; pointer-events:none;
                   transition:max-width .28s cubic-bezier(.2,.8,.2,1),opacity .2s,padding .28s,border-width .28s; }
    .corner-menu.choice-surface { border-color:#d5d7dc; box-shadow:0 4px 18px #0003; }
    .corner.menu-left .corner-menu { left:auto; right:40px; }
    .corner.open .corner-menu { max-width:320px; padding:4px; border-width:1px; opacity:1; visibility:visible; pointer-events:auto; }
    .segmented-control { position:relative; display:flex; flex:0 0 auto; align-items:center; gap:2px; padding:0; }
    .segmented-control-pill { position:absolute; z-index:0; top:0; left:0; height:36px; border-radius:999px; background:#e7e8eb;
                   transition:transform .22s cubic-bezier(.2,.8,.2,1),width .22s cubic-bezier(.2,.8,.2,1),opacity .2s; pointer-events:none; }
    .choice-surface .segmented-control-option { position:relative; z-index:1; flex:0 0 auto; min-width:66px; min-height:36px;
                   padding:7px 14px; background:transparent; color:#6c7079; font:15px/1.2 system-ui,sans-serif; transition:color .16s ease; }
    .choice-surface .segmented-control-option:hover { background:transparent; color:#202127; }
    .choice-surface .segmented-control-option[aria-pressed="true"] { color:#282a30; font-weight:650; }
    .corner button,.word-menu button { border:0; border-radius:999px; background:transparent; color:inherit; padding:6px 9px; font:inherit; white-space:nowrap; cursor:pointer; }
    /* 세그먼트 선택지는 선택 알약만 배경을 갖는다. hover 배경을 겹쳐 그리지 않는다. */
    .corner button:not(.segmented-control-option):hover,.word-menu button:not(.segmented-control-option):hover { background:#f0f1f3; }
    .corner .count { display:inline-flex; align-items:center; justify-content:center; min-width:36px; height:36px; padding:0 8px; border-radius:50%; background:#b75a4b; color:white; font-weight:600; box-shadow:0 3px 12px #0003; transition:background-color .22s cubic-bezier(.2,.8,.2,1); }
    .corner.done .count { background:#4f805d; }
    .corner.working .count { background:#5f6368; }
    /* 일반 버튼 hover 규칙이 카운트를 덮어써 흰 글자가 흰 배경에 묻히지 않게 한다 */
    .corner button.count:hover { background:#a24b3f; color:#fff; }
    .corner.done button.count:hover { background:#426e50; color:#fff; }
    .corner.working button.count:hover { background:#4e5257; color:#fff; }
    .corner .count svg { width:16px; height:16px; display:block; }
    .corner .count-glyph { display:inline-flex; align-items:center; justify-content:center; line-height:1; }
    .corner .count-glyph.enter { animation:pg-glyph-in .2s cubic-bezier(.2,.8,.2,1); }
    .corner.working .count svg { animation:pg-spin .8s linear infinite; }
    @keyframes pg-glyph-in { from { opacity:0; transform:scale(.65); } to { opacity:1; transform:scale(1); } }
    @keyframes pg-spin { to { transform:rotate(360deg); } }
    .word-menu { position:fixed; z-index:2147483647; width:max-content; max-width:calc(100vw - 16px); font:15px/1.2 system-ui,sans-serif; }
    :host([data-theme="dark"]) .corner-menu { background:#202126; color:#f0f0f2; box-shadow:0 4px 18px #0008; }
    :host([data-theme="dark"]) .segmented-control-pill { background:#45474f; }
    :host([data-theme="dark"]) .choice-surface { border-color:#4a4c54; background:#202126; color:#f0f0f2; box-shadow:0 4px 18px #0008; }
    :host([data-theme="dark"]) .choice-surface .segmented-control-option { color:#b2b4bc; }
    :host([data-theme="dark"]) .choice-surface .segmented-control-option:hover { color:#f0f0f2; }
    :host([data-theme="dark"]) .choice-surface .segmented-control-option[aria-pressed="true"] { color:#f6f6f7; }
    :host([data-theme="dark"]) .corner button:not(.segmented-control-option):hover,:host([data-theme="dark"]) .word-menu button:not(.segmented-control-option):hover { background:#383a41; }
    .sweep-layer { position:fixed; z-index:2147483645; pointer-events:none; overflow:hidden; }
    /* 덮개는 편집기 뒤의 실제 페이지 배경색을 따른다. 찾지 못하면 라이트 테마 기본색 #f7f8fa */
    .ink-bar { position:absolute; box-sizing:border-box; overflow:hidden; border-radius:3px;
               background:var(--ink-cover, #f7f8fa); box-shadow:inset 0 0 0 1px #0000000f, 0 1px 5px #00000024;
               clip-path:inset(0 100% 0 0);
               transition:clip-path .07s cubic-bezier(.2,.8,.2,1),background-color .18s ease,box-shadow .18s ease,opacity .12s linear; }
    .ink-bar.covered { clip-path:inset(0); }
    .ink-bar.verified { background:#3f7350; box-shadow:inset 0 1px 0 #ffffff47, 0 1px 6px #3f735059; }
    .ink-bar.reveal { clip-path:inset(0 0 0 100%); transition:clip-path .17s cubic-bezier(.2,.8,.2,1); }
    .ink-bar.retract { opacity:0; }
    /* 배경색을 찾지 못한 경우 다크 테마 기본 덮개 #17181b, 검증색은 낮은 채도 초록 */
    :host([data-theme="dark"]) .ink-bar { background:var(--ink-cover, #17181b); box-shadow:inset 0 0 0 1px #ffffff12, 0 1px 6px #00000099; }
    :host([data-theme="dark"]) .ink-bar.verified { background:#356347; box-shadow:inset 0 1px 0 #ffffff26, 0 1px 7px #00000099; }
    @media (prefers-reduced-motion: reduce) { .corner-menu,.ink-bar { transition:none !important; } .corner .count-glyph.enter,.corner.working .count svg { animation:none; } }
    button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #ccc; background: #fff; cursor: pointer; }
    .notice { position: fixed; z-index: 2147483647; left: 50%; bottom: 24px; transform: translateX(-50%);
              background: #202124; color: #fff; font: 14px sans-serif; padding: 10px 16px; border-radius: 8px; }
    :host([data-theme="dark"]) .notice { background:#303137; color:#f0f0f2; }
  `;
  root.appendChild(style);
  return root;
}

/** 배지에 표시할 상태. 문서 상태에서 계산해서 넘긴다. */
export interface BadgeView {
  items: Detection[];        // 선택 가능한 항목 (위치는 기준 텍스트 또는 현재 텍스트)
  count: number;             // 원문으로 남은 항목 수. 0이면 ✓
  busy?: boolean;            // 편집기 반영 작업이 진행 중인가
  hasChanges: boolean;       // 확장이 글자를 바꾼 적이 있는가
  choice: Choice | 'mixed';
  getChoice?: (detection: Detection) => Choice;
  toRendered?: (start: number, end: number) => { start: number; end: number };
}

const WORKING_SHOW_DELAY_MS = 120;
const WORKING_MIN_VISIBLE_MS = 320;

interface BadgeDisplayState {
  token: string;
  workingShownAt: number;
  showTimer?: number;
  hideTimer?: number;
  pendingView?: BadgeView;
}

const badgeDisplayStates = new WeakMap<HTMLElement, BadgeDisplayState>();

function createWorkingIcon(): SVGSVGElement {
  const [width, height, , , pathData] = faCircleNotch.icon;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  const paths = Array.isArray(pathData) ? pathData : [pathData];
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'currentColor');
    path.setAttribute('d', d);
    svg.appendChild(path);
  }
  return svg;
}

// 입력 요소마다 배지를 따로 둔다. 화면에 입력창이 여러 개여도 각자의 감지 건수를 보여 준다.
const badges = new Map<HTMLElement, HTMLDivElement>();
const counts = new Map<HTMLElement, Detection[]>();
const choiceHandlers = new Map<HTMLElement, (detections: Detection[], choice: Choice) => void>();
const views = new Map<HTMLElement, BadgeView>();
const mappers = new Map<HTMLElement, (start: number, end: number) => { start: number; end: number }>();
const editorListeners = new Map<HTMLElement, EventListener>();
const editorKeyListeners = new Map<HTMLElement, EventListener>();
let openWordMenu: HTMLDivElement | null = null;
let closeTimer: number | undefined;

const SWEEP_COVER_MS = 70;
const SWEEP_REVEAL_DELAY_MS = 40;
const SWEEP_REVEAL_MS = 170;
const SWEEP_RETRACT_MS = 120;
const SWEEP_FRAME_FALLBACK_MS = 48;

interface SweepRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

type SweepPhase = 'cover' | 'hidden' | 'verified' | 'reveal' | 'retract';

/**
 * 편집기 텍스트를 복제하지 않고, 바뀌는 구간 위에 불투명한 잉크 막대를 그렸다가
 * 실제 쓰기 검증 뒤 걷는 전환 레이어. 텍스트 레이아웃·서체·줄바꿈은 편집기 그대로 둔다.
 */
interface SweepState {
  input: HTMLElement;
  layer: HTMLDivElement;
  bars: HTMLDivElement[];
  sourceText: string;
  targetText: string;
  sourceRanges: SweepRange[];
  targetRanges: SweepRange[];
  sourceRects: SweepRect[];
  targetRects: SweepRect[];
  phase: SweepPhase;
  disposed: boolean;
  timers: Set<number>;
}

const generations = new WeakMap<HTMLElement, number>();
const activeTransitions = new WeakMap<HTMLElement, number>();
const sweeps = new Map<HTMLElement, Set<SweepState>>();
let sweepGeometryFrame = 0;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => { window.setTimeout(resolve, ms); });
}

/** 첫 프레임을 보장하되 백그라운드 탭에서는 타이머로 진행한다. */
function nextFrameWithFallback(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; resolve(); };
    requestAnimationFrame(() => requestAnimationFrame(finish));
    window.setTimeout(finish, SWEEP_FRAME_FALLBACK_MS);
  });
}

function disposeSweep(sweep: SweepState) {
  if (sweep.disposed) return;
  sweep.disposed = true;
  for (const timer of sweep.timers) window.clearTimeout(timer);
  sweep.timers.clear();
  sweep.layer.remove();
  const set = sweeps.get(sweep.input);
  if (set) {
    set.delete(sweep);
    if (!set.size) sweeps.delete(sweep.input);
  }
}

function disposeInputSweeps(input: HTMLElement) {
  const set = sweeps.get(input);
  if (!set) return;
  for (const sweep of [...set]) disposeSweep(sweep);
}

function measureTextControlRects(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string,
  ranges: SweepRange[],
): SweepRect[] {
  if (!ranges.length) return [];
  const rect = input.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return [];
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
    overflow: 'hidden',
  });
  const markers: HTMLElement[] = [];
  let cursor = 0;
  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    if (range.start < cursor || range.end > text.length || range.end <= range.start) continue;
    mirror.append(document.createTextNode(text.slice(cursor, range.start)));
    const marker = document.createElement('span');
    marker.textContent = text.slice(range.start, range.end);
    mirror.append(marker);
    markers.push(marker);
    cursor = range.end;
  }
  mirror.append(document.createTextNode(text.slice(cursor)));
  document.documentElement.appendChild(mirror);
  const measured: SweepRect[] = [];
  for (const marker of markers) {
    for (const r of [...marker.getClientRects()]) {
      if (r.width > 0 && r.height > 0) measured.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
  }
  mirror.remove();
  return measured;
}

function measureContentEditableRects(input: HTMLElement, text: string, ranges: SweepRange[]): SweepRect[] {
  if (!ranges.length || readEditorText(input) !== text) return [];
  const measured: SweepRect[] = [];
  for (const range of ranges) {
    if (range.start < 0 || range.end <= range.start) continue;
    const domRange = createContentEditableRange(input, range.start, range.end);
    if (!domRange) continue;
    for (const r of [...domRange.getClientRects()]) {
      if (r.width > 0 && r.height > 0) measured.push({ left: r.left, top: r.top, width: r.width, height: r.height });
    }
  }
  return measured;
}

function measureSweepRanges(input: HTMLElement, text: string, ranges: SweepRange[]): SweepRect[] {
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
    return measureTextControlRects(input, text, ranges);
  }
  return measureContentEditableRects(input, text, ranges);
}

function mergeSweepRects(rects: SweepRect[]): SweepRect[] {
  const sorted = rects
    .map((r) => ({ left: r.left - 2, top: r.top - 1, width: r.width + 4, height: r.height + 2 }))
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const merged: SweepRect[] = [];
  for (const rect of sorted) {
    const hit = merged.find((m) => Math.abs(m.top - rect.top) <= 1 && Math.abs(m.height - rect.height) <= 1 &&
      rect.left <= m.left + m.width + 2 && rect.left + rect.width + 2 >= m.left);
    if (!hit) {
      merged.push({ ...rect });
      continue;
    }
    const right = Math.max(hit.left + hit.width, rect.left + rect.width);
    hit.left = Math.min(hit.left, rect.left);
    hit.width = right - hit.left;
  }
  return merged;
}

function applySweepBarPhase(bar: HTMLDivElement, phase: SweepPhase) {
  if (phase === 'cover') return;
  if (phase === 'retract') {
    bar.classList.add('retract');
    return;
  }
  bar.classList.add('covered');
  if (phase === 'verified' || phase === 'reveal') bar.classList.add('verified');
  if (phase === 'reveal') bar.classList.add('reveal');
}

function readCoverColor(input: HTMLElement): string | null {
  const layers: BackgroundLayer[] = [];
  let node: Element | null = input;
  while (node) {
    const style = getComputedStyle(node);
    layers.push({ backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage });
    if (node.parentElement) {
      node = node.parentElement;
    } else {
      const root = node.getRootNode();
      node = root instanceof ShadowRoot ? root.host : null;
    }
  }
  return resolveCoverColor(layers);
}

function refreshSweepGeometry(sweep: SweepState) {
  if (sweep.disposed) return;
  const { input } = sweep;
  if (!input.isConnected) { disposeSweep(sweep); return; }
  const rect = input.getBoundingClientRect();
  const visible = getVisibleEditorBounds(input, rect);
  if (visible.right <= visible.left || visible.bottom <= visible.top) {
    sweep.layer.style.display = 'none';
    return;
  }
  const fullyVisible = visible.left === rect.left && visible.top === rect.top &&
    visible.right === rect.right && visible.bottom === rect.bottom;
  sweep.layer.style.display = 'block';
  const coverColor = readCoverColor(input);
  if (coverColor) sweep.layer.style.setProperty('--ink-cover', coverColor);
  else sweep.layer.style.removeProperty('--ink-cover');
  Object.assign(sweep.layer.style, {
    left: `${visible.left}px`, top: `${visible.top}px`,
    width: `${visible.right - visible.left}px`, height: `${visible.bottom - visible.top}px`,
    borderRadius: fullyVisible ? getComputedStyle(input).borderRadius : '0',
  });

  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
    sweep.sourceRects = measureTextControlRects(input, sweep.sourceText, sweep.sourceRanges);
    sweep.targetRects = measureTextControlRects(input, sweep.targetText, sweep.targetRanges);
  } else {
    const actual = readEditorText(input);
    const source = measureContentEditableRects(input, sweep.sourceText, sweep.sourceRanges);
    const target = measureContentEditableRects(input, sweep.targetText, sweep.targetRanges);
    if (actual === sweep.targetText && target.length) {
      // 실제 텍스트가 목표로 바뀐 뒤에는 원본 좌표가 더 이상 유효하지 않다.
      sweep.sourceRects = [];
      sweep.targetRects = target;
    } else {
      if (source.length) sweep.sourceRects = source;
      if (target.length) sweep.targetRects = target;
    }
  }

  const clipped = mergeSweepRects([...sweep.sourceRects, ...sweep.targetRects]).flatMap((r) => {
    const left = Math.max(visible.left, r.left);
    const top = Math.max(visible.top, r.top);
    const right = Math.min(visible.right, r.left + r.width);
    const bottom = Math.min(visible.bottom, r.top + r.height);
    return right > left && bottom > top
      ? [{ left: left - visible.left, top: top - visible.top, width: right - left, height: bottom - top }]
      : [];
  });

  while (sweep.bars.length < clipped.length) {
    const bar = document.createElement('div');
    bar.className = 'ink-bar';
    applySweepBarPhase(bar, sweep.phase);
    sweep.layer.appendChild(bar);
    sweep.bars.push(bar);
  }
  while (sweep.bars.length > clipped.length) sweep.bars.pop()?.remove();
  clipped.forEach((r, index) => {
    Object.assign(sweep.bars[index]!.style, {
      left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`,
    });
  });
}

function scheduleSweepGeometrySync() {
  if (sweepGeometryFrame) return;
  sweepGeometryFrame = requestAnimationFrame(() => {
    sweepGeometryFrame = 0;
    for (const set of [...sweeps.values()]) for (const sweep of [...set]) refreshSweepGeometry(sweep);
  });
}

window.addEventListener('scroll', scheduleSweepGeometrySync, true);
window.addEventListener('resize', scheduleSweepGeometrySync);

/** 전환은 큐에 넣지 않는다. 마지막 선택의 전환만 화면을 소유한다. */
export function transitionEditorText(
  input: HTMLElement,
  originalText: string,
  edits: InlineTransition[],
  commit: () => Promise<boolean>,
): Promise<boolean> {
  const generation = (generations.get(input) ?? 0) + 1;
  generations.set(input, generation);
  activeTransitions.set(input, generation);
  disposeInputSweeps(input);
  if (!edits.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return trackTransition(input, generation, queueTransitionWrite(input, generation, commit));
  }
  return trackTransition(input, generation, runSweep(input, originalText, edits, commit, generation));
}

/** 사용자 입력은 진행 중인 스윕과 아직 시작하지 않은 이전 쓰기를 무효화한다. */
export function interruptTextTransition(input: HTMLElement): boolean {
  const active = activeTransitions.has(input) || (sweeps.get(input)?.size ?? 0) > 0;
  if (!active) return false;
  generations.set(input, (generations.get(input) ?? 0) + 1);
  activeTransitions.delete(input);
  disposeInputSweeps(input);
  return true;
}

function trackTransition(input: HTMLElement, generation: number, result: Promise<boolean>): Promise<boolean> {
  return result.finally(() => {
    if (activeTransitions.get(input) === generation) activeTransitions.delete(input);
  });
}

function queueTransitionWrite(input: HTMLElement, generation: number, commit: () => Promise<boolean>): Promise<boolean> {
  return queueEditorWrite(input, () =>
    generations.get(input) === generation ? commit() : Promise.resolve(false),
  ).catch(() => false);
}

async function runSweep(
  input: HTMLElement,
  originalText: string,
  edits: InlineTransition[],
  commit: () => Promise<boolean>,
  generation: number,
): Promise<boolean> {
  const targetText = applySweepEdits(originalText, edits);
  const ranges = sweepRanges(originalText, edits);
  const layer = document.createElement('div');
  layer.className = 'sweep-layer';
  getRoot().appendChild(layer);
  const sweep: SweepState = {
    input, layer, bars: [],
    sourceText: originalText, targetText,
    sourceRanges: ranges.source, targetRanges: ranges.target,
    sourceRects: [], targetRects: [],
    phase: 'cover', disposed: false, timers: new Set(),
  };
  const set = sweeps.get(input) ?? new Set<SweepState>();
  set.add(sweep);
  sweeps.set(input, set);
  refreshSweepGeometry(sweep);
  if (!sweep.bars.length) {
    disposeSweep(sweep);
    return queueTransitionWrite(input, generation, commit);
  }

  // 첫 프레임에 막대를 숨긴 상태를 그린 뒤 왼쪽에서 오른쪽으로 덮는다.
  await nextFrameWithFallback();
  if (sweep.disposed || generations.get(input) !== generation) { disposeSweep(sweep); return false; }
  sweep.phase = 'hidden';
  for (const bar of sweep.bars) bar.classList.add('covered');
  await wait(SWEEP_COVER_MS);
  if (sweep.disposed || generations.get(input) !== generation) { disposeSweep(sweep); return false; }

  const committed = await queueTransitionWrite(input, generation, commit);
  if (sweep.disposed || generations.get(input) !== generation) { disposeSweep(sweep); return false; }
  if (!committed) {
    sweep.phase = 'retract';
    for (const bar of sweep.bars) bar.classList.add('retract');
    await wait(SWEEP_RETRACT_MS);
    disposeSweep(sweep);
    return false;
  }

  // 검증된 결과만 초록 상태로 바꾸고, 다음 상태 갱신 뒤 짧게 머문다.
  sweep.phase = 'verified';
  refreshSweepGeometry(sweep);
  for (const bar of sweep.bars) applySweepBarPhase(bar, 'verified');
  const revealStart = window.setTimeout(() => {
    sweep.timers.delete(revealStart);
    if (sweep.disposed || generations.get(input) !== generation) return;
    sweep.phase = 'reveal';
    for (const bar of sweep.bars) bar.classList.add('reveal');
    const cleanup = window.setTimeout(() => {
      sweep.timers.delete(cleanup);
      disposeSweep(sweep);
    }, SWEEP_REVEAL_MS + 60);
    sweep.timers.add(cleanup);
  }, SWEEP_REVEAL_DELAY_MS);
  sweep.timers.add(revealStart);
  return true;
}

function place(input: HTMLElement, badge: HTMLDivElement) {
  const field = composerRoot(input);
  const rect = field.getBoundingClientRect();
  const visible = getVisibleEditorBounds(field, rect);
  const view = views.get(input);
  if (!input.isConnected || visible.right <= visible.left || visible.bottom <= visible.top ||
    (view && view.count === 0 && !view.hasChanges && !view.busy)) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'flex';
  // 편집기 내부 텍스트 상자가 아닌 전송 컨트롤까지 포함한 입력 필드 경계를 기준으로 둔다.
  const badgeRect = badge.getBoundingClientRect();
  const width = badgeRect.width || 36;
  const height = badgeRect.height || 36;
  const gap = 8;
  const left = Math.max(8, Math.min(innerWidth - width - 8, visible.left));
  const above = visible.top - height - gap;
  const below = visible.bottom + gap;
  const top = above >= 8
    ? above
    : Math.max(4, Math.min(innerHeight - height - 4, below));
  // 메뉴가 화면 오른쪽에 잘리지 않도록 공간이 부족하면 배지의 왼쪽으로 펼친다.
  badge.classList.toggle('menu-left', left + width + 40 + 320 + 8 > innerWidth);
  badge.style.top = `${top}px`;
  badge.style.left = `${left}px`;
}

function alternatives(detection: Detection): { choice: Choice; label: string; available: boolean }[] {
  const generalText = generalize(detection);
  const canGeneralize = supportsGeneralization(detection);
  return [
    { choice: 'keep', label: CHOICE_LABEL.keep, available: true },
    { choice: 'mask', label: CHOICE_LABEL.mask, available: true },
    { choice: 'generalize', label: CHOICE_LABEL.generalize, available: canGeneralize && !!generalText },
  ];
}

function closeWordMenu() { openWordMenu?.remove(); openWordMenu = null; }

function syncChoicePill(track: HTMLElement) {
  syncPillControl(track);
}

function selectChoice(track: HTMLElement, choice: Choice | 'mixed') {
  setPillControlValue(track, choice);
}

function createChoiceTrack(
  options: { choice: Choice; label: string }[],
  selected: Choice | 'mixed',
  ariaLabel: string,
  onChoice: (choice: Choice) => void,
): HTMLDivElement {
  return createPillControl(options.map(({ choice, label }) => ({ value: choice, label })), selected,
    ariaLabel, onChoice);
}

/** 현재 눌린 버튼(aria-pressed)에 맞춰 알약 위치만 다시 잰다. 선택 상태는 건드리지 않는다. */
function layoutPill(input: HTMLElement) {
  const menu = badges.get(input)?.querySelector<HTMLElement>('.corner-menu');
  const track = menu?.querySelector<HTMLElement>('.segmented-control');
  if (track) syncChoicePill(track);
}

function setBadgeChoice(input: HTMLElement, choice: Choice | 'mixed') {
  const menu = badges.get(input)?.querySelector<HTMLElement>('.corner-menu');
  const track = menu?.querySelector<HTMLElement>('.segmented-control');
  if (track) selectChoice(track, choice);
}

function setOpen(input: HTMLElement, open: boolean) {
  const badge = badges.get(input);
  if (!badge) return;
  badge.classList.toggle('open', open);
  if (open) {
    // 배지 메뉴와 감지 항목 메뉴가 같은 위치에 겹쳐 열리지 않게 한다.
    closeWordMenu();
    // 접힌 상태에서 잰 알약 위치는 0이다. 펼칠 때 다시 계산한다.
    // 선택 상태는 이미 눌린 버튼(aria-pressed)에 있으므로 views의 이전 값을 다시 적용하지 않는다.
    layoutPill(input);
    requestAnimationFrame(() => place(input, badge));
  }
}

function closeAllBadges() {
  for (const input of badges.keys()) setOpen(input, false);
}

function openForDetection(input: HTMLElement, detection: Detection, focusFirst = false) {
  closeWordMenu();
  closeAllBadges();
  const choices = alternatives(detection).filter(({ available }) => available);
  const currentChoice = views.get(input)?.getChoice?.(detection) ?? 'keep';
  const selected = choices.some(({ choice }) => choice === currentChoice)
    ? currentChoice : choices.some(({ choice }) => choice === 'mask') ? 'mask' : 'keep';
  const menu = document.createElement('div'); menu.className = 'word-menu choice-surface';
  const track = createChoiceTrack(choices, selected, `${LABEL[detection.type] ?? '감지 항목'} 처리 방식`, (choice) => {
    choiceHandlers.get(input)?.([detection], choice);
    closeWordMenu();
  });
  menu.appendChild(track);
  getRoot().appendChild(menu);
  syncChoicePill(track);
  const rect = getDetectionRect(input, detection);
  const left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.left));
  const below = rect.bottom + 6;
  const top = below + menu.offsetHeight <= innerHeight - 8 ? below : Math.max(8, rect.top - menu.offsetHeight - 6);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  openWordMenu = menu;
  if (focusFirst) (track.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ?? track.querySelector<HTMLButtonElement>('button'))?.focus();
}

function getEditorOffset(input: HTMLElement): number {
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
    try { return input.selectionStart ?? -1; } catch { return -1; }
  }
  const selection = document.getSelection();
  if (!selection?.rangeCount || !input.contains(selection.anchorNode)) return -1;
  const range = document.createRange();
  range.selectNodeContents(input);
  range.setEnd(selection.anchorNode!, selection.anchorOffset);
  return range.toString().length;
}

function getDetectionRect(input: HTMLElement, detection: Detection): DOMRect {
  const map = mappers.get(input) ?? ((start: number, end: number) => ({ start, end }));
  const { start: detectionStart, end: detectionEnd } = map(detection.start, detection.end);
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
    const inputRect = input.getBoundingClientRect();
    const style = getComputedStyle(input);
    const mirror = document.createElement('div');
    Object.assign(mirror.style, {
      position: 'fixed', visibility: 'hidden', left: `${inputRect.left - input.scrollLeft}px`, top: `${inputRect.top - input.scrollTop}px`,
      width: `${inputRect.width}px`, height: 'auto', boxSizing: style.boxSizing, padding: style.padding,
      border: style.border, font: style.font, letterSpacing: style.letterSpacing, lineHeight: style.lineHeight,
      whiteSpace: input instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre', overflowWrap: 'break-word',
      wordBreak: style.wordBreak, overflow: 'hidden',
    });
    const value = input.value;
    const start = Math.max(0, Math.min(detectionStart, value.length));
    const end = Math.max(start, Math.min(detectionEnd, value.length));
    mirror.textContent = value.slice(0, start);
    const marker = document.createElement('span'); marker.textContent = value.slice(start, end) || '\u200b';
    mirror.appendChild(marker); mirror.append(value.slice(end) || '\u200b');
    document.documentElement.appendChild(mirror);
    const rect = marker.getBoundingClientRect(); mirror.remove();
    if (rect.width || rect.height) return rect;
    return inputRect;
  }
  const walker = document.createTreeWalker(input, NodeFilter.SHOW_TEXT); let pos = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const len = node.textContent?.length ?? 0;
    if (detectionStart < pos + len && detectionEnd <= pos + len) {
      const range = document.createRange(); range.setStart(node, detectionStart - pos); range.setEnd(node, detectionEnd - pos);
      return range.getBoundingClientRect();
    }
    pos += len;
  }
  return input.getBoundingClientRect();
}

function renderBadgeCounter(input: HTMLElement, badge: HTMLDivElement, mode: 'working' | 'count', count: number) {
  const token = mode === 'working' ? 'working' : count === 0 ? 'done' : `count:${count}`;
  const state = badgeDisplayStates.get(input) ?? { token: '', workingShownAt: 0 };
  badgeDisplayStates.set(input, state);

  badge.classList.toggle('working', mode === 'working');
  badge.classList.toggle('done', mode !== 'working' && count === 0);

  const counter = badge.querySelector<HTMLButtonElement>('.count');
  if (!counter) return;

  if (mode === 'working') counter.setAttribute('aria-busy', 'true');
  else counter.removeAttribute('aria-busy');

  if (state.token === token) return;
  const animate = state.token !== '';
  state.token = token;

  const glyph = document.createElement('span');
  glyph.className = animate ? 'count-glyph enter' : 'count-glyph';
  if (mode === 'working') glyph.appendChild(createWorkingIcon());
  else glyph.textContent = count ? String(count) : '✓';
  counter.replaceChildren(glyph);
}

function syncBadgeStatus(input: HTMLElement, badge: HTMLDivElement, view: BadgeView) {
  let state = badgeDisplayStates.get(input);
  if (!state) {
    state = { token: '', workingShownAt: 0 };
    badgeDisplayStates.set(input, state);
  }
  const currentState = state;

  if (view.busy) {
    clearTimeout(currentState.hideTimer);
    currentState.hideTimer = undefined;
    currentState.pendingView = undefined;
    if (currentState.token === 'working') {
      renderBadgeCounter(input, badge, 'working', view.count);
      return;
    }
    if (!currentState.showTimer) {
      currentState.showTimer = window.setTimeout(() => {
        currentState.showTimer = undefined;
        if (!input.isConnected || !badges.has(input)) return;
        const latest = views.get(input);
        if (!latest?.busy) return;
        currentState.workingShownAt = performance.now();
        renderBadgeCounter(input, badge, 'working', latest.count);
        place(input, badge);
      }, WORKING_SHOW_DELAY_MS);
    }
    return;
  }

  clearTimeout(currentState.showTimer);
  currentState.showTimer = undefined;

  if (currentState.token === 'working') {
    const elapsed = performance.now() - currentState.workingShownAt;
    const remaining = Math.max(0, WORKING_MIN_VISIBLE_MS - elapsed);
    if (remaining > 0) {
      currentState.pendingView = view;
      clearTimeout(currentState.hideTimer);
      currentState.hideTimer = window.setTimeout(() => {
        currentState.hideTimer = undefined;
        const nextView = currentState.pendingView;
        currentState.pendingView = undefined;
        if (!nextView || !input.isConnected || !badges.has(input)) return;
        renderBadgeCounter(input, badge, 'count', nextView.count);
        place(input, badge);
      }, remaining);
      return;
    }
  }

  clearTimeout(currentState.hideTimer);
  currentState.hideTimer = undefined;
  currentState.pendingView = undefined;
  renderBadgeCounter(input, badge, 'count', view.count);
}

export function updateBadge(
  input: HTMLElement,
  items: Detection[],
  onChoice: (detections: Detection[], choice: Choice) => void,
  view: BadgeView,
) {
  let badge = badges.get(input);
  if (!badge) {
    badge = document.createElement('div'); badge.className = 'corner';
    const menu = document.createElement('div'); menu.className = 'corner-menu choice-surface';
    const track = createChoiceTrack((['keep', 'mask', 'generalize'] as Choice[]).map((choice) => ({
      choice, label: CHOICE_LABEL[choice],
    })), 'keep', '감지 항목 처리 방식', (choice) => {
      // 쓰기·전환이 끝날 때까지 기다리지 말고 클릭 즉시 알약을 옮긴다.
      choiceHandlers.get(input)?.(counts.get(input) ?? [], choice);
    });
    menu.appendChild(track);
    const countButton = document.createElement('button'); countButton.className = 'count'; countButton.setAttribute('aria-label', '개인 정보 전체 처리');
    badge.append(menu, countButton);
    const menuEl = menu;
    badge.addEventListener('mouseenter', () => { clearTimeout(closeTimer); setOpen(input, true); });
    menuEl.addEventListener('mouseenter', () => { clearTimeout(closeTimer); setOpen(input, true); });
    const closeLater = () => {
      closeTimer = window.setTimeout(() => {
        if (badge?.matches(':hover') || menuEl.matches(':hover')) return;
        setOpen(input, false);
      }, 250);
    };
    badge.addEventListener('mouseleave', closeLater);
    badge.addEventListener('focusin', () => { clearTimeout(closeTimer); setOpen(input, true); });
    badge.addEventListener('focusout', (event) => {
      if (event.relatedTarget instanceof Node && badge?.contains(event.relatedTarget)) return;
      closeLater();
    });
    countButton.addEventListener('click', () => {
      const open = !badge?.classList.contains('open');
      clearTimeout(closeTimer);
      setOpen(input, open);
    });
    badges.set(input, badge);
    getRoot().appendChild(badge);
  }
  counts.set(input, items); choiceHandlers.set(input, onChoice); views.set(input, view);
  mappers.set(input, view.toRendered ?? ((start: number, end: number) => ({ start, end })));
  setBadgeChoice(input, view.choice);

  syncBadgeStatus(input, badge, view);
  place(input, badge);

  const oldListener = editorListeners.get(input);
  if (oldListener) input.removeEventListener('click', oldListener);
  const onEditorClick: EventListener = () => {
    const list = counts.get(input) ?? [];
    const map = mappers.get(input)!;
    const offset = getEditorOffset(input);
    const hit = list.find((d) => {
      const r = map(d.start, d.end);
      return offset >= r.start && offset <= r.end;
    });
    if (hit) openForDetection(input, hit); else closeWordMenu();
  };
  editorListeners.set(input, onEditorClick);
  input.addEventListener('click', onEditorClick);

  const onEditorKeyDown: EventListener = (rawEvent) => {
    const event = rawEvent as KeyboardEvent;
    if (event.key !== 'ArrowDown' || !event.altKey || event.isComposing) return;
    const map = mappers.get(input)!;
    const offset = getEditorOffset(input);
    const hit = (counts.get(input) ?? []).find((d) => {
      const r = map(d.start, d.end);
      return offset >= r.start && offset <= r.end;
    });
    if (!hit) return;
    event.preventDefault();
    openForDetection(input, hit, true);
  };
  const oldKeyListener = editorKeyListeners.get(input);
  if (oldKeyListener) input.removeEventListener('keydown', oldKeyListener);
  editorKeyListeners.set(input, onEditorKeyDown);
  input.addEventListener('keydown', onEditorKeyDown);
}

// 닫힌 shadow root 안에서 일어난 클릭은 document에서 보면 host로 리타게팅된다.
// composedPath에 host가 있으면 '안쪽 클릭'이므로 메뉴를 닫지 않는다.
document.addEventListener('pointerdown', (event) => {
  if (host && event.composedPath().includes(host)) return;
  closeWordMenu();
  closeAllBadges();
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  closeWordMenu(); closeAllBadges();
});
document.addEventListener('input', () => { closeWordMenu(); }, true);

export function removeBadge(input: HTMLElement) {
  const display = badgeDisplayStates.get(input);
  if (display) {
    clearTimeout(display.showTimer);
    clearTimeout(display.hideTimer);
    badgeDisplayStates.delete(input);
  }
  interruptTextTransition(input);
  badges.get(input)?.remove();
  badges.delete(input);
  counts.delete(input);
  choiceHandlers.delete(input);
  views.delete(input);
  mappers.delete(input);
  const listener = editorListeners.get(input);
  if (listener) input.removeEventListener('click', listener);
  editorListeners.delete(input);
  const keyListener = editorKeyListeners.get(input);
  if (keyListener) input.removeEventListener('keydown', keyListener);
  editorKeyListeners.delete(input);
  closeWordMenu();
}

// 스크롤·화면 크기 변경으로 입력창이 움직이면 배지도 따라간다.
let placeFrame = 0;
function placeAll() {
  placeFrame = 0;
  for (const [input, badge] of badges) place(input, badge);
}
const schedulePlace = () => {
  if (placeFrame === 0) placeFrame = requestAnimationFrame(placeAll);
};
window.addEventListener('scroll', schedulePlace, true);
window.addEventListener('resize', schedulePlace);

/** 몇 초 뒤 사라지는 안내 문구 (alert 는 페이지를 멈추게 해서 쓰지 않는다) */
export function showNotice(message: string, ms = 4000) {
  const el = document.createElement('div');
  el.className = 'notice';
  el.setAttribute('role', 'status');
  el.textContent = message;
  getRoot().appendChild(el);
  setTimeout(() => el.remove(), ms);
}
