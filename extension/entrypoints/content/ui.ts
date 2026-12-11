// 설계 문서 5-6 UI 레이어
// - 입력창 모서리 배지: 감지된 민감 정보 건수
// - 전송 확인 팝업: 항목별 [마스킹 / 일반화 / 그대로]
// Shadow DOM(closed) 안에 그려 사이트 CSS·스크립트와 분리한다.
// 메뉴의 열림 상태는 이 모듈만 소유한다. 배지 클릭이 '바깥 클릭'으로 오판되지 않게 한다.

import type { Detection } from '../../src/shared/types';
import { diffEdits, generalize, mask, ReplacementMap, type Choice, type InlineTransition } from '../../src/engine/transform';
import { queueEditorWrite } from '../../src/adapters/editor';
import { PII_LABEL } from '../../src/shared/labels';
import { rangeMapper } from './highlight';

const CHOICE_LABEL: Record<Choice, string> = { keep: '원문', mask: '마스킹', generalize: '일반화' };

const LABEL: Record<string, string> = PII_LABEL;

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
    .corner { position: fixed; z-index: 2147483646; display:flex; align-items:center; width:28px; height:28px; font: 13px/1.2 system-ui,sans-serif;
              padding:0; border:0; border-radius:999px; background:transparent; color:#202124; }
    .corner-menu { position:absolute; left:32px; top:50%; transform:translateY(-50%); display:flex; align-items:center; gap:2px;
                   box-sizing:border-box; height:36px; max-width:0; padding:0; overflow:hidden; white-space:nowrap;
                   border:0 solid transparent; border-radius:999px; background:#fff; box-shadow:0 3px 12px #0002;
                   opacity:0; transition:max-width .28s cubic-bezier(.2,.8,.2,1),opacity .2s,padding .28s,border-width .28s; }
    .corner.menu-left .corner-menu { left:auto; right:32px; }
    .corner.open .corner-menu { max-width:260px; padding:3px; border-width:1px; opacity:1; }
    .choice-track { position:relative; display:flex; flex:0 0 auto; align-items:center; gap:2px; padding:0; }
    .choice-pill { position:absolute; z-index:0; top:0; left:0; height:28px; border-radius:999px; background:#e8eaed;
                   transition:transform .28s cubic-bezier(.2,.8,.2,1),width .28s cubic-bezier(.2,.8,.2,1),opacity .2s; pointer-events:none; }
    .corner-menu .choice { position:relative; z-index:1; flex:0 0 auto; background:transparent; }
    .corner-menu .choice:hover { background:transparent; }
    .corner-menu .choice[aria-pressed="true"] { font-weight:600; }
    .corner button,.word-menu button { border:0; border-radius:999px; background:transparent; color:inherit; padding:6px 9px; font:inherit; white-space:nowrap; cursor:pointer; }
    .corner button:hover,.word-menu button:hover { background:#f0f1f3; }
    .corner .count { min-width:28px; height:28px; padding:0 6px; border-radius:50%; background:#d93025; color:white; font-weight:600; box-shadow:0 3px 12px #0003; }
    .corner.done .count { background:#188038; }
    /* 일반 버튼 hover 규칙이 카운트를 덮어써 흰 글자가 흰 배경에 묻히지 않게 한다 */
    .corner button.count:hover { background:#d93025; color:#fff; }
    .corner.done button.count:hover { background:#188038; color:#fff; }
    .word-menu { position:fixed; z-index:2147483647; display:flex; gap:3px; padding:4px; border:1px solid #ddd; border-radius:999px; background:#fff; color:#202124; box-shadow:0 4px 18px #0003; font:13px system-ui,sans-serif; }
    .word-menu button { background:#f7f7f7; }
    .word-menu button:disabled { opacity:.45; cursor:default; }
    .transition-layer { position:fixed; z-index:2147483645; pointer-events:none; overflow:hidden; }
    .transition-copy { position:absolute; inset:0; overflow:hidden; transition:opacity .14s linear; }
    .roll { position:relative; display:inline-block; overflow:hidden; vertical-align:top; white-space:pre; height:1.4em; transition:width .28s cubic-bezier(.2,.8,.2,1); }
    .roll span { display:block; transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s; white-space:pre; }
    .roll .before { position:relative; }
    .roll .after { position:absolute; left:0; top:0; width:max-content; transform:translateY(100%); opacity:0; }
    .roll.go .before { transform:translateY(-100%); opacity:0; }
    .roll.go .after { transform:none; opacity:1; }
    .corner-groups { position:absolute; right:0; bottom:36px; display:none; flex-direction:column; gap:2px; box-sizing:border-box;
                     width:max-content; min-width:240px; max-width:360px; max-height:50vh; overflow:auto; padding:6px;
                     border-radius:12px; background:#fff; color:#202124; box-shadow:0 4px 18px #0003; font:13px/1.35 system-ui,sans-serif; }
    .corner:not(.menu-left) .corner-groups { right:auto; left:0; }
    .corner.groups-down .corner-groups { bottom:auto; top:36px; }
    .corner.open .corner-groups.has { display:flex; }
    .g-row { display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:8px; }
    .g-row:hover { background:#f6f7f8; }
    .g-info { flex:1; min-width:0; }
    .g-head { font-weight:600; }
    .g-head .g-n { color:#5f6368; font-weight:normal; margin-left:4px; }
    .g-words { color:#5f6368; font-size:12px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:200px; }
    .g-choices { display:flex; gap:2px; flex:0 0 auto; }
    .corner .g-choices button { padding:4px 8px; font-size:12px; border-radius:999px; background:#f1f3f4; }
    .corner .g-choices button[aria-pressed="true"] { background:#202124; color:#fff; }
    .corner .g-choices button:disabled { opacity:.4; cursor:default; }
    @media (prefers-reduced-motion: reduce) { .corner-menu,.roll,.roll span { transition:none !important; } }
    .overlay { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.35);
               display: flex; align-items: center; justify-content: center; font: 14px sans-serif; }
    .dialog { background: #fff; color: #111; border-radius: 12px; padding: 20px; width: 460px; max-height: 80vh; overflow: auto; }
    .row { border-top: 1px solid #eee; padding: 10px 0; }
    .meta { color: #666; font-size: 12px; margin: 4px 0 6px; }
    .note { color: #b06000; font-size: 12px; margin-bottom: 8px; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px; }
    button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid #ccc; background: #fff; cursor: pointer; }
    .notice { position: fixed; z-index: 2147483647; left: 50%; bottom: 24px; transform: translateX(-50%);
              background: #202124; color: #fff; font: 14px sans-serif; padding: 10px 16px; border-radius: 8px; }
    button.primary { background: #1a73e8; color: #fff; border-color: #1a73e8; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .count { color: #5f6368; font-weight: normal; margin-left: 4px; }
    .item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0 0; }
    .item select { font-size: 12px; }
    .times { color: #5f6368; font-size: 12px; }
    .change { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0; }
    .orig, .result { font: 14px ui-monospace, Consolas, monospace; padding: 2px 8px; border-radius: 6px;
                     max-width: 100%; overflow-wrap: anywhere; }
    .orig { background: #fde8e6; color: #a50e0e; }
    .result { background: #e6f4ea; color: #0d652d; }
    .result.keep { background: #f1f3f4; color: #5f6368; }
    .arrow { color: #5f6368; }
  `;
  root.appendChild(style);
  return root;
}

/** 배지에 표시할 상태. 문서 상태에서 계산해서 넘긴다. */
export interface BadgeView {
  items: Detection[];        // 선택 가능한 항목 (위치는 기준 텍스트 또는 현재 텍스트)
  count: number;             // 원문으로 남은 항목 수. 0이면 ✓
  hasChanges: boolean;       // 확장이 글자를 바꾼 적이 있는가
  choice: Choice | 'mixed';
  toRendered?: (start: number, end: number) => { start: number; end: number };
  /** 항목별 지금 선택 (종류별 묶음 패널에 표시) */
  choiceOf?: (d: Detection) => Choice;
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

/**
 * 입력창 하나에 붙는 전환 오버레이. 새 선택이 들어와도 레이어를 버리지 않고
 * 새 복사본을 위에 겹쳐 바꾼다. 이전 복사본은 짧게 사라지므로 글자가 끊기지 않는다.
 */
interface Overlay {
  layer: HTMLDivElement;
  /** textarea를 투명하게 만든 뒤에도 복사 레이어가 원래 색을 유지하도록 불변 값으로 보관한다. */
  computed: EditorTextStyle;
  /** 지금 복사본이 굴러온 기준 텍스트. 중간에 끼어들면 기준부터 다시 굴린다. */
  from: string;
  startedAt: number;
  animMs: number;
  color: string; colorPriority: string; caret: string; caretPriority: string;
}

type EditorTextStyle = Pick<CSSStyleDeclaration,
  'boxSizing' | 'padding' | 'border' | 'font' | 'letterSpacing' | 'lineHeight' |
  'color' | 'textAlign' | 'textIndent' | 'wordBreak' | 'direction' | 'tabSize' | 'fontSize'>;

const overlays = new WeakMap<HTMLElement, Overlay>();
const generations = new WeakMap<HTMLElement, number>();
const activeTransitions = new WeakMap<HTMLElement, number>();

function ensureOverlay(input: HTMLElement): Overlay {
  const existing = overlays.get(input);
  if (existing) return existing;
  const rect = input.getBoundingClientRect();
  const liveStyle = getComputedStyle(input);
  // getComputedStyle() 결과는 live CSSStyleDeclaration이다. 아래에서 input 색을 투명하게 바꾸면
  // 참조해 둔 computed.color도 투명으로 바뀌어, 오버레이의 두 글자 모두 보이지 않는다.
  const computed: EditorTextStyle = {
    boxSizing: liveStyle.boxSizing, padding: liveStyle.padding, border: liveStyle.border,
    font: liveStyle.font, letterSpacing: liveStyle.letterSpacing, lineHeight: liveStyle.lineHeight,
    color: liveStyle.color, textAlign: liveStyle.textAlign, textIndent: liveStyle.textIndent,
    wordBreak: liveStyle.wordBreak, direction: liveStyle.direction, tabSize: liveStyle.tabSize,
    fontSize: liveStyle.fontSize,
  };
  const layer = document.createElement('div'); layer.className = 'transition-layer';
  Object.assign(layer.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
  getRoot().appendChild(layer);
  const overlay: Overlay = {
    layer, computed, from: '', startedAt: Number.NEGATIVE_INFINITY, animMs: 0,
    color: input.style.getPropertyValue('color'), colorPriority: input.style.getPropertyPriority('color'),
    caret: input.style.getPropertyValue('caret-color'), caretPriority: input.style.getPropertyPriority('caret-color'),
  };
  input.style.setProperty('color', 'transparent', 'important');
  input.style.setProperty('caret-color', 'transparent', 'important');
  overlays.set(input, overlay);
  return overlay;
}

function disposeOverlay(input: HTMLElement) {
  const overlay = overlays.get(input);
  if (!overlay) return;
  overlays.delete(input);
  overlay.layer.remove();
  if (overlay.color) input.style.setProperty('color', overlay.color, overlay.colorPriority);
  else input.style.removeProperty('color');
  if (overlay.caret) input.style.setProperty('caret-color', overlay.caret, overlay.caretPriority);
  else input.style.removeProperty('caret-color');
}

/** 편집 목록을 텍스트에 적용해 도착 텍스트를 구한다. */
function applyEdits(text: string, edits: InlineTransition[]): string {
  let out = '';
  let cursor = 0;
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    if (edit.start < cursor) continue;
    out += text.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  return out + text.slice(cursor);
}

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
  if (!edits.length || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return trackTransition(input, generation, queueTransitionWrite(input, generation, commit));
  }
  return trackTransition(input, generation, runTransition(input, originalText, edits, commit, generation));
}

/** 사용자 입력은 진행 중 오버레이와 아직 시작하지 않은 이전 쓰기를 무효화한다. */
export function interruptTextTransition(input: HTMLElement): boolean {
  const active = activeTransitions.has(input) || overlays.has(input);
  if (!active) return false;
  generations.set(input, (generations.get(input) ?? 0) + 1);
  activeTransitions.delete(input);
  disposeOverlay(input);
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

async function runTransition(
  input: HTMLElement,
  originalText: string,
  edits: InlineTransition[],
  commit: () => Promise<boolean>,
  generation: number,
): Promise<boolean> {
  const overlay = ensureOverlay(input);
  const now = performance.now();
  // 굴러가는 도중이면 화면에 실제로 보이는 기준(from)부터 새 목표로 다시 굴린다.
  // 도착 상태(to)에서 시작하면 마스킹 직후 원문을 누를 때 마스킹이 한 번 번쩍인다.
  const midFlight = now - overlay.startedAt < overlay.animMs;
  const targetText = applyEdits(originalText, edits);
  const fromText = midFlight ? overlay.from : originalText;
  const animEdits = fromText === originalText ? edits : diffEdits(fromText, targetText);

  if (!animEdits.length) {
    // 끼어든 선택이 지금 보이는 기준 텍스트로 되돌리는 경우. 굴림 없이 결과만 반영한다.
    const done = queueTransitionWrite(input, generation, commit);
    done.then(() => { if (generations.get(input) === generation) disposeOverlay(input); });
    return done;
  }

  const previous = overlay.layer.lastElementChild as HTMLElement | null;
  const { copy, rolls } = appendCopy(overlay.layer, input, overlay.computed, fromText, animEdits);

  // 원본 목업과 같은 굴림: 새 복사본은 즉시 보이고, 두 프레임 뒤 구간별 이동을 시작한다.
  // rAF가 멈춘 백그라운드 탭에서는 타이머로 시작을 보장한다.
  let motionStarted = false;
  let motionFallback: number | undefined;
  const startMotion = () => {
    if (motionStarted) return;
    motionStarted = true;
    clearTimeout(motionFallback);
    if (generations.get(input) !== generation) { copy.remove(); return; }
    for (const roll of rolls) {
      roll.node.classList.add('go');
      roll.node.style.width = `${roll.width}px`;
    }
  };
  for (const roll of rolls) {
    roll.node.style.transitionDelay = `${roll.delay}ms`;
    for (const child of roll.node.children) (child as HTMLElement).style.transitionDelay = `${roll.delay}ms`;
  }
  motionFallback = window.setTimeout(startMotion, 48);
  requestAnimationFrame(() => requestAnimationFrame(startMotion));
  if (previous) {
    // 이전 복사본은 지금 보이는 상태에서 짧게 사라진다. 겹치는 동안 글자가 비지 않는다.
    previous.style.opacity = '0';
    setTimeout(() => previous.remove(), 160);
  }
  overlay.from = fromText;
  overlay.startedAt = now;
  overlay.animMs = 280 + Math.max(0, rolls.length - 1) * 70;

  const duration = 300 + rolls.length * 70;
  const started = performance.now();
  // 쓰기만 직렬화한다. 애니메이션은 쓰기 큐와 무관하게 이미 시작됐다.
  const commitPromise = queueTransitionWrite(input, generation, commit);
  commitPromise.then((ok) => {
    if (!ok && generations.get(input) === generation) disposeOverlay(input);
  });

  const committed = await commitPromise;
  await new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, duration - (performance.now() - started))));
  if (generations.get(input) === generation) disposeOverlay(input);
  return committed;
}

function appendCopy(
  layer: HTMLDivElement,
  input: HTMLElement,
  computed: EditorTextStyle,
  originalText: string,
  edits: InlineTransition[],
): { copy: HTMLDivElement; rolls: { node: HTMLSpanElement; width: number; delay: number }[] } {
  const copy = document.createElement('div'); copy.className = 'transition-copy';
  Object.assign(copy.style, {
    boxSizing: computed.boxSizing, padding: computed.padding, border: computed.border,
    font: computed.font, letterSpacing: computed.letterSpacing, lineHeight: computed.lineHeight,
    color: computed.color, textAlign: computed.textAlign, textIndent: computed.textIndent,
    whiteSpace: input instanceof HTMLInputElement ? 'pre' : 'pre-wrap', overflowWrap: 'break-word',
    wordBreak: computed.wordBreak, direction: computed.direction, tabSize: computed.tabSize,
    transform: `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`,
  });
  layer.appendChild(copy);

  const ordered = [...edits].sort((a, b) => a.start - b.start);
  let cursor = 0;
  const rolls: { node: HTMLSpanElement; width: number; delay: number }[] = [];
  ordered.forEach((edit, index) => {
    if (edit.start < cursor || edit.end > originalText.length) return;
    copy.append(document.createTextNode(originalText.slice(cursor, edit.start)));
    const roll = document.createElement('span'); roll.className = 'roll';
    const before = document.createElement('span'); before.className = 'before'; before.textContent = originalText.slice(edit.start, edit.end);
    const after = document.createElement('span'); after.className = 'after'; after.textContent = edit.replacement;
    roll.append(before, after); copy.append(roll);
    roll.style.height = `${parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.4}px`;
    roll.style.width = `${before.getBoundingClientRect().width}px`;
    rolls.push({ node: roll, width: after.getBoundingClientRect().width, delay: index * 70 });
    cursor = edit.end;
  });
  copy.append(document.createTextNode(originalText.slice(cursor)));
  return { copy, rolls };
}

/**
 * 배지를 붙일 기준 상자. 입력란(contenteditable)은 테두리 상자보다 작아서,
 * 그 위에 두면 상자 안쪽 글자·버튼을 가린다. 사이트의 입력 상자(form 등) 바깥에 둔다.
 */
function badgeAnchor(input: HTMLElement): HTMLElement {
  return input.closest<HTMLElement>('form, fieldset') ?? input;
}

function place(input: HTMLElement, badge: HTMLDivElement) {
  const rect = badgeAnchor(input).getBoundingClientRect();
  const view = views.get(input);
  if (!input.isConnected || (rect.width === 0 && rect.height === 0) || (view && view.count === 0 && !view.hasChanges)) {
    badge.style.display = 'none';
    return;
  }
  badge.style.display = 'flex';
  // 입력 상자 바깥 위, 오른쪽 끝에 둔다 (상자 안 글자·버튼을 가리지 않게). 위에 자리가 없으면 아래에 둔다.
  const size = 28;
  const gap = 6;
  const left = Math.max(8, Math.min(innerWidth - size - 8, rect.right - size));
  const above = rect.top - size - gap;
  const top = above >= 4 ? above : Math.min(innerHeight - size - 4, rect.bottom + gap);
  // 메뉴가 화면 오른쪽에 잘리지 않도록 공간이 부족하면 배지의 왼쪽으로 펼친다.
  badge.classList.toggle('menu-left', left + size + 32 + 260 + 8 > innerWidth);
  // 종류별 패널은 화면 위쪽 공간이 모자라면 배지 아래로 펼친다
  badge.classList.toggle('groups-down', top < innerHeight / 2);
  badge.style.top = `${top}px`;
  badge.style.left = `${left}px`;
}

function alternatives(detection: Detection): { choice: Choice; label: string; available: boolean }[] {
  const map = new ReplacementMap();
  const maskText = mask(detection, map);
  const generalText = generalize(detection, map);
  return [
    { choice: 'keep', label: CHOICE_LABEL.keep, available: true },
    { choice: 'mask', label: CHOICE_LABEL.mask, available: true },
    { choice: 'generalize', label: CHOICE_LABEL.generalize, available: !!generalText && generalText !== maskText },
  ];
}

function closeWordMenu() { openWordMenu?.remove(); openWordMenu = null; }

/** 현재 눌린 버튼(aria-pressed)에 맞춰 알약 위치만 다시 잰다. 선택 상태는 건드리지 않는다. */
function layoutPill(input: HTMLElement) {
  const menu = badges.get(input)?.querySelector<HTMLElement>('.corner-menu');
  const pill = menu?.querySelector<HTMLElement>('.choice-pill');
  if (!pill) return;
  const selected = menu?.querySelector<HTMLButtonElement>('.choice[aria-pressed="true"]');
  if (selected) {
    pill.style.opacity = '1';
    pill.style.width = `${selected.offsetWidth}px`;
    pill.style.transform = `translateX(${selected.offsetLeft}px)`;
  } else {
    pill.style.opacity = '0';
  }
}

/** 항목을 종류별로 묶는다 (글에 처음 나온 순서). 같은 단어는 한 번만 보여 주고 개수를 센다 */
function groupByType(items: Detection[]): { type: string; items: Detection[] }[] {
  const order: string[] = [];
  const map = new Map<string, Detection[]>();
  for (const d of [...items].sort((a, b) => a.start - b.start)) {
    if (!map.has(d.type)) { map.set(d.type, []); order.push(d.type); }
    map.get(d.type)!.push(d);
  }
  return order.map((type) => ({ type, items: map.get(type)! }));
}

function renderGroups(input: HTMLElement, badge: HTMLDivElement) {
  const panel = badge.querySelector<HTMLDivElement>('.corner-groups');
  if (!panel) return;
  const items = counts.get(input) ?? [];
  const view = views.get(input);
  const choiceOf = view?.choiceOf ?? (() => 'keep' as Choice);
  panel.replaceChildren();
  panel.classList.toggle('has', items.length > 0);
  for (const group of groupByType(items)) {
    const row = document.createElement('div'); row.className = 'g-row';
    const info = document.createElement('div'); info.className = 'g-info';
    const head = document.createElement('div'); head.className = 'g-head';
    head.textContent = LABEL[group.type] ?? group.type;
    const n = document.createElement('span'); n.className = 'g-n'; n.textContent = `${group.items.length}개`;
    head.appendChild(n);
    const words = document.createElement('div'); words.className = 'g-words';
    const seen = new Map<string, number>();
    group.items.forEach((d) => seen.set(d.text, (seen.get(d.text) ?? 0) + 1));
    words.textContent = [...seen].map(([w, c]) => (c > 1 ? `${w} ×${c}` : w)).join(', ');
    words.title = words.textContent;
    info.append(head, words);

    const choices = group.items.map(choiceOf);
    const current = choices.every((c) => c === choices[0]) ? choices[0] : null;
    // 일반화 규칙이 없는 종류(카드·계좌번호 등)는 일반화 버튼을 끈다
    const canGeneralize = group.items.some((d) => {
      const g = generalize(d, new ReplacementMap());
      return g !== null && g !== mask(d, new ReplacementMap());
    });
    const box = document.createElement('div'); box.className = 'g-choices';
    (['keep', 'mask', 'generalize'] as Choice[]).forEach((choice) => {
      const button = document.createElement('button');
      button.textContent = CHOICE_LABEL[choice];
      button.setAttribute('aria-pressed', String(current === choice));
      button.setAttribute('aria-label', `${LABEL[group.type] ?? group.type} ${CHOICE_LABEL[choice]}`);
      button.disabled = choice === 'generalize' && !canGeneralize;
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        choiceHandlers.get(input)?.(group.items, choice);
      });
      box.appendChild(button);
    });
    row.append(info, box);
    panel.appendChild(row);
  }
}

function setBadgeChoice(input: HTMLElement, choice: Choice | 'mixed') {
  const menu = badges.get(input)?.querySelector<HTMLElement>('.corner-menu');
  const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>('.choice') ?? [])];
  buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.choice === choice)));
  layoutPill(input);
}

function setOpen(input: HTMLElement, open: boolean) {
  const badge = badges.get(input);
  if (!badge) return;
  badge.classList.toggle('open', open);
  if (open) {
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
  const menu = document.createElement('div'); menu.className = 'word-menu';
  menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', '민감 정보 대안');
  alternatives(detection).forEach(({ choice, label, available }) => {
    const button = document.createElement('button'); button.textContent = label;
    button.dataset.choice = choice;
    button.disabled = !available;
    button.addEventListener('click', (event) => {
      if (!available) return;
      event.stopPropagation(); choiceHandlers.get(input)?.([detection], choice); closeWordMenu();
    }); menu.appendChild(button);
  });
  getRoot().appendChild(menu);
  const rect = getDetectionRect(input, detection);
  menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.left))}px`;
  menu.style.top = `${Math.min(innerHeight - 48, rect.bottom + 6)}px`;
  openWordMenu = menu;
  if (focusFirst) menu.querySelector<HTMLButtonElement>('button')?.focus();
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
  // innerText 기준 위치 → 텍스트 노드 위치 (문단 사이 줄바꿈 보정)
  const range = rangeMapper(input)(detectionStart, detectionEnd);
  const rect = range?.getBoundingClientRect();
  return rect && (rect.width || rect.height) ? rect : input.getBoundingClientRect();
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
    const menu = document.createElement('div'); menu.className = 'corner-menu';
    const track = document.createElement('div'); track.className = 'choice-track';
    const pill = document.createElement('span'); pill.className = 'choice-pill'; pill.setAttribute('aria-hidden', 'true');
    track.appendChild(pill);
    (['keep', 'mask', 'generalize'] as Choice[]).forEach((choice) => {
      const button = document.createElement('button'); button.className = 'choice'; button.dataset.choice = choice;
      button.setAttribute('aria-pressed', 'false');
      button.textContent = CHOICE_LABEL[choice];
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        // 쓰기·전환이 끝날 때까지 기다리지 말고 클릭 즉시 알약을 옮긴다.
        setBadgeChoice(input, choice);
        choiceHandlers.get(input)?.(counts.get(input) ?? [], choice);
      }); track.appendChild(button);
    });
    menu.appendChild(track);
    const countButton = document.createElement('button'); countButton.className = 'count'; countButton.setAttribute('aria-label', '민감 정보 전체 처리');
    // 종류별 묶음: 이름은 이름끼리, 주소는 주소끼리 한 줄에서 보고 한 번에 고른다
    const groups = document.createElement('div'); groups.className = 'corner-groups';
    groups.setAttribute('role', 'group'); groups.setAttribute('aria-label', '종류별 처리');
    badge.append(menu, countButton, groups);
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

  badge.classList.toggle('done', view.count === 0);
  const counter = badge.querySelector<HTMLButtonElement>('.count');
  if (counter) counter.textContent = view.count ? String(view.count) : '✓';
  renderGroups(input, badge);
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

/** 사용자가 고른 결과를 돌려준다. 취소하면 null */
export function showConfirm(
  detections: Detection[],
  opts: {
    l2Incomplete: boolean;
    defaultAction: 'mask' | 'generalize';
    /** 지금 고른 선택으로 각 항목이 무엇으로 바뀌는지 (null = 그대로) */
    preview?: (choices: Choice[]) => (string | null)[];
  },
): Promise<{ detection: Detection; choice: Choice }[] | null> {
  const r = getRoot();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    const dialog = document.createElement('div');
    dialog.className = 'dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', '민감 정보 확인');

    const title = document.createElement('h3');
    title.textContent = `민감 정보 ${detections.length}개가 포함되어 있어요`;
    dialog.appendChild(title);

    if (opts.l2Incomplete) {
      const note = document.createElement('div');
      note.className = 'note';
      note.textContent = '정밀 검사가 아직 끝나지 않았어요. 이름·주소는 놓쳤을 수 있어요.';
      dialog.appendChild(note);
    }

    // 지문이 길면 항목이 많아지므로 종류별로 묶는다 (이름은 이름끼리, 주소는 주소끼리).
    // 같은 단어가 여러 번 나오면 한 줄로 합치고(×2), 그 줄의 선택을 모든 위치에 적용한다.
    // 원래 단어는 확장 안(닫힌 Shadow DOM)에서만 보여 주고 어디에도 저장하지 않는다.
    const OPTIONS: [Choice, string][] = [['mask', '마스킹'], ['generalize', '일반화'], ['keep', '그대로']];
    const makeSelect = (label: string, extra?: [string, string]) => {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', label);
      if (extra) { const o = document.createElement('option'); o.value = extra[0]; o.textContent = extra[1]; sel.appendChild(o); }
      OPTIONS.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      return sel;
    };

    type Line = { indices: number[]; select: HTMLSelectElement; result: HTMLSpanElement };
    const lines: Line[] = [];
    const groups = new Map<string, Map<string, number[]>>(); // 종류 → 단어 → detections 번호 (처음 나온 순서)
    detections
      .map((d, i) => ({ d, i }))
      .sort((a, b) => a.d.start - b.d.start)
      .forEach(({ d, i }) => {
        const byText = groups.get(d.type) ?? new Map<string, number[]>();
        groups.set(d.type, byText);
        byText.set(d.text, [...(byText.get(d.text) ?? []), i]);
      });

    const choiceOf = new Array<Choice>(detections.length).fill(opts.defaultAction);

    groups.forEach((byText, type) => {
      const label = LABEL[type] ?? type;
      const row = document.createElement('div');
      row.className = 'row';
      const name = document.createElement('strong');
      name.textContent = label;
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = `${byText.size}개`;
      name.appendChild(count);
      // 묶음 선택: 바꾸면 아래 모든 단어에 적용. 단어별로 다르게 고르면 "직접 선택"으로 표시
      const groupSel = makeSelect(`${label} 모두 처리 방법`, ['mixed', '직접 선택']);
      groupSel.value = opts.defaultAction;
      const head = document.createElement('div');
      head.className = 'head';
      head.append(name, groupSel);
      row.appendChild(head);

      const groupLines: Line[] = [];
      byText.forEach((indices, text) => {
        const item = document.createElement('div');
        item.className = 'item';
        const change = document.createElement('div');
        change.className = 'change';
        const orig = document.createElement('span');
        orig.className = 'orig';
        orig.textContent = text;
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.textContent = '→';
        const result = document.createElement('span');
        result.className = 'result';
        change.append(orig, arrow, result);
        if (indices.length > 1) {
          const times = document.createElement('span');
          times.className = 'times';
          times.textContent = `×${indices.length}`;
          change.appendChild(times);
        }
        const first = detections[indices[0]!]!;
        change.title = `근거: ${first.reason}`;
        const sel = makeSelect(`${label} ${text} 처리 방법`);
        sel.value = opts.defaultAction;
        // 단어가 하나뿐인 묶음은 위의 묶음 선택 하나로 충분하다
        if (byText.size === 1) sel.style.display = 'none';
        item.append(change, sel);
        row.appendChild(item);
        const line = { indices, select: sel, result };
        lines.push(line);
        groupLines.push(line);
        sel.addEventListener('change', () => {
          const vals = new Set(groupLines.map((l) => l.select.value));
          groupSel.value = vals.size === 1 ? [...vals][0]! : 'mixed';
          refresh();
        });
      });

      // 종류가 하나뿐인 L1 형식(전화번호 등)은 근거를 한 줄로 보여 준다
      const reasons = new Set([...byText.values()].map((ix) => detections[ix[0]!]!.reason));
      if (reasons.size === 1) {
        const meta = document.createElement('div');
        meta.className = 'meta';
        meta.textContent = `근거: ${[...reasons][0]}`;
        row.appendChild(meta);
      }

      groupSel.addEventListener('change', () => {
        if (groupSel.value === 'mixed') return;
        groupLines.forEach((l) => { l.select.value = groupSel.value; });
        refresh();
      });
      dialog.appendChild(row);
    });

    // 선택을 바꿀 때마다 미리보기 갱신 (번호가 앞뒤 항목에 따라 달라지므로 전체를 다시 계산)
    function refresh() {
      lines.forEach((l) => l.indices.forEach((i) => { choiceOf[i] = l.select.value as Choice; }));
      const reps = opts.preview?.(choiceOf) ?? choiceOf.map(() => null);
      lines.forEach((l) => {
        const i = l.indices[0]!;
        const keep = choiceOf[i] === 'keep';
        l.result.classList.toggle('keep', keep);
        l.result.textContent = keep ? '그대로 전송' : reps[i] ?? '';
      });
    }
    refresh();

    const actions = document.createElement('div');
    actions.className = 'actions';
    const cancel = document.createElement('button');
    cancel.textContent = '취소';
    const ok = document.createElement('button');
    ok.className = 'primary';
    ok.textContent = '적용 후 전송';
    actions.append(cancel, ok);
    dialog.appendChild(actions);
    overlay.appendChild(dialog);
    r.appendChild(overlay);
    ok.focus({ preventScroll: true }); // 항목이 많아도 맨 위(첫 항목)부터 보이게

    const close = (result: { detection: Detection; choice: Choice }[] | null) => {
      overlay.remove();
      resolve(result);
    };
    cancel.addEventListener('click', () => close(null));
    ok.addEventListener('click', () =>
      close(detections.map((d, i) => ({ detection: d, choice: choiceOf[i] ?? 'mask' }))),
    );
    overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
  });
}

/** 몇 초 뒤 사라지는 안내 문구 (alert 는 페이지를 멈추게 해서 쓰지 않는다) */
export function showNotice(message: string, ms = 4000) {
  const el = document.createElement('div');
  el.className = 'notice';
  el.setAttribute('role', 'status');
  el.textContent = message;
  getRoot().appendChild(el);
  setTimeout(() => el.remove(), ms);
}
