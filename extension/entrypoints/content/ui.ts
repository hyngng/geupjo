// 입력창 모서리의 상태 뱃지, 선택 메뉴, 비모달 안내 UI.
// Shadow DOM(closed) 안에 그려 사이트 CSS·스크립트와 분리한다.
// 메뉴의 열림 상태는 이 모듈만 소유한다. 배지 클릭이 '바깥 클릭'으로 오판되지 않게 한다.

import { faCircleNotch } from '@fortawesome/free-solid-svg-icons';
import type { Detection } from '../../src/shared/types';
import { diffEdits, generalize, supportsGeneralization, type Choice, type InlineTransition } from '../../src/engine/transform';
import { composerRoot, queueEditorWrite } from '../../src/adapters/editor';
import { getVisibleEditorBounds } from '../../src/adapters/visibleBounds';
import { createPillControl, setPillControlValue, syncPillControl } from '../../src/ui/segmentedControl';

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
                   border:1px solid #ddd; border-radius:999px; background:#fff; color:#202124; box-shadow:0 4px 18px #0003; white-space:nowrap; }
    .corner-menu { position:absolute; left:40px; top:50%; transform:translateY(-50%); display:flex; align-items:center; gap:2px;
                   box-sizing:border-box; height:46px; max-width:0; padding:0; overflow:hidden; white-space:nowrap;
                   border:0 solid transparent; border-radius:999px; background:#fff; color:#202124; box-shadow:0 3px 12px #0002;
                   opacity:0; transition:max-width .28s cubic-bezier(.2,.8,.2,1),opacity .2s,padding .28s,border-width .28s; }
    .corner-menu.choice-surface { border-color:#ddd; box-shadow:0 4px 18px #0003; }
    .corner.menu-left .corner-menu { left:auto; right:40px; }
    .corner.open .corner-menu { max-width:320px; padding:4px; border-width:1px; opacity:1; }
    .segmented-control { position:relative; display:flex; flex:0 0 auto; align-items:center; gap:2px; padding:0; }
    .segmented-control-pill { position:absolute; z-index:0; top:0; left:0; height:36px; border-radius:999px; background:#e7e8eb;
                   transition:transform .22s cubic-bezier(.2,.8,.2,1),width .22s cubic-bezier(.2,.8,.2,1),opacity .2s; pointer-events:none; }
    .choice-surface .segmented-control-option { position:relative; z-index:1; flex:0 0 auto; min-width:66px; min-height:36px;
                   padding:7px 14px; background:transparent; color:#6c7079; font:15px/1.2 system-ui,sans-serif; }
    .choice-surface .segmented-control-option:hover { background:transparent; }
    .choice-surface .segmented-control-option[aria-pressed="true"] { color:#282a30; font-weight:600; }
    .corner button,.word-menu button { border:0; border-radius:999px; background:transparent; color:inherit; padding:6px 9px; font:inherit; white-space:nowrap; cursor:pointer; }
    .corner button:hover,.word-menu button:hover { background:#f0f1f3; }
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
    :host([data-theme="dark"]) .choice-surface { border-color:#41434a; background:#202126; color:#f0f0f2; box-shadow:0 4px 18px #0008; }
    :host([data-theme="dark"]) .choice-surface .segmented-control-option { color:#b2b4bc; }
    :host([data-theme="dark"]) .choice-surface .segmented-control-option[aria-pressed="true"] { color:#f6f6f7; }
    :host([data-theme="dark"]) .corner button:hover,:host([data-theme="dark"]) .word-menu button:hover { background:#383a41; }
    .transition-layer { position:fixed; z-index:2147483645; pointer-events:none; overflow:hidden; }
    .transition-copy { position:absolute; box-sizing:border-box; overflow:hidden; transition:opacity .14s linear; }
    .roll { position:relative; display:inline-block; max-width:100%; overflow:hidden; vertical-align:top; white-space:pre; height:1.4em; transition:width .28s cubic-bezier(.2,.8,.2,1); }
    .roll span { display:block; transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s; white-space:pre; }
    .roll .before { position:relative; }
    .roll .after { position:absolute; left:0; top:0; width:max-content; transform:translateY(100%); opacity:0; }
    .roll.go .before { transform:translateY(-100%); opacity:0; }
    .roll.go .after { transform:none; opacity:1; }
    @media (prefers-reduced-motion: reduce) { .corner-menu,.roll,.roll span { transition:none !important; } .corner .count-glyph.enter,.corner.working .count svg { animation:none; } }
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

/**
 * 입력창 하나에 붙는 전환 오버레이. 새 선택이 들어와도 레이어를 버리지 않고
 * 새 복사본을 위에 겹쳐 바꾼다. 이전 복사본은 짧게 사라지므로 글자가 끊기지 않는다.
 */
interface Overlay {
  layer: HTMLDivElement;
  copies: Set<HTMLDivElement>;
  resizeObserver: ResizeObserver | null;
  scrollListener: EventListener;
  /** textarea를 투명하게 만든 뒤에도 복사 레이어가 원래 색을 유지하도록 불변 값으로 보관한다. */
  computed: EditorTextStyle;
  /** 지금 복사본이 굴러온 기준 텍스트. 중간에 끼어들면 기준부터 다시 굴린다. */
  from: string;
  visualUntil: number;
  color: string; colorPriority: string; caret: string; caretPriority: string;
}

type EditorTextStyle = Pick<CSSStyleDeclaration,
  'boxSizing' | 'padding' | 'border' | 'font' | 'letterSpacing' | 'lineHeight' |
  'color' | 'textAlign' | 'textIndent' | 'wordBreak' | 'direction' | 'tabSize' | 'fontSize'>;

const overlays = new WeakMap<HTMLElement, Overlay>();
const generations = new WeakMap<HTMLElement, number>();
const activeTransitions = new WeakMap<HTMLElement, number>();
const overlayInputs = new Set<HTMLElement>();
let overlayGeometryFrame = 0;

function syncOverlayGeometry(input: HTMLElement, overlay: Overlay) {
  if (!input.isConnected) { disposeOverlay(input); return; }
  const rect = input.getBoundingClientRect();
  const visible = getVisibleEditorBounds(input, rect);
  if (visible.right <= visible.left || visible.bottom <= visible.top) {
    overlay.layer.style.display = 'none';
    return;
  }
  overlay.layer.style.display = 'block';
  const fullyVisible = visible.left === rect.left && visible.top === rect.top &&
    visible.right === rect.right && visible.bottom === rect.bottom;
  Object.assign(overlay.layer.style, {
    left: `${visible.left}px`, top: `${visible.top}px`,
    width: `${visible.right - visible.left}px`, height: `${visible.bottom - visible.top}px`,
    borderRadius: fullyVisible ? getComputedStyle(input).borderRadius : '0',
  });
  const transform = `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`;
  for (const copy of overlay.copies) Object.assign(copy.style, {
    left: `${rect.left - visible.left}px`, top: `${rect.top - visible.top}px`,
    width: `${rect.width}px`, height: `${rect.height}px`, transform,
  });
}

function syncAllOverlayGeometry() {
  for (const input of [...overlayInputs]) {
    const overlay = overlays.get(input);
    if (overlay) syncOverlayGeometry(input, overlay);
    else overlayInputs.delete(input);
  }
}

function scheduleOverlayGeometrySync() {
  if (overlayGeometryFrame) return;
  overlayGeometryFrame = requestAnimationFrame(() => {
    overlayGeometryFrame = 0;
    syncAllOverlayGeometry();
  });
}

window.addEventListener('scroll', scheduleOverlayGeometrySync, true);
window.addEventListener('resize', scheduleOverlayGeometrySync);

function ensureOverlay(input: HTMLElement): Overlay {
  const existing = overlays.get(input);
  if (existing) return existing;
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
  getRoot().appendChild(layer);
  const overlay: Overlay = {
    layer, copies: new Set(), resizeObserver: null, scrollListener: scheduleOverlayGeometrySync,
    computed, from: '', visualUntil: Number.NEGATIVE_INFINITY,
    color: input.style.getPropertyValue('color'), colorPriority: input.style.getPropertyPriority('color'),
    caret: input.style.getPropertyValue('caret-color'), caretPriority: input.style.getPropertyPriority('caret-color'),
  };
  input.style.setProperty('color', 'transparent', 'important');
  input.style.setProperty('caret-color', 'transparent', 'important');
  overlays.set(input, overlay);
  overlayInputs.add(input);
  overlay.resizeObserver = new ResizeObserver(() => scheduleOverlayGeometrySync());
  overlay.resizeObserver.observe(input);
  input.addEventListener('scroll', overlay.scrollListener, true);
  syncOverlayGeometry(input, overlay);
  return overlay;
}

function disposeOverlay(input: HTMLElement) {
  const overlay = overlays.get(input);
  if (!overlay) return;
  overlays.delete(input);
  overlayInputs.delete(input);
  overlay.resizeObserver?.disconnect();
  input.removeEventListener('scroll', overlay.scrollListener, true);
  overlay.layer.remove();
  overlay.copies.clear();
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
  const midFlight = now < overlay.visualUntil;
  const targetText = applyEdits(originalText, edits);
  const fromText = midFlight ? overlay.from : originalText;
  const animEdits = fromText === originalText ? edits : diffEdits(fromText, targetText);

  if (!animEdits.length) {
    // 끼어든 선택이 지금 보이는 기준 텍스트로 되돌리는 경우. 굴림 없이 결과만 반영한다.
    const done = queueTransitionWrite(input, generation, commit);
    done.then(() => { if (generations.get(input) === generation) disposeOverlay(input); });
    return done;
  }

  const previous = overlay.layer.lastElementChild as HTMLDivElement | null;
  const { copy, rolls } = appendCopy(overlay, input, overlay.computed, fromText, animEdits);

  // 원본 목업과 같은 굴림: 새 복사본은 즉시 보이고, 두 프레임 뒤 구간별 이동을 시작한다.
  // rAF가 멈춘 백그라운드 탭에서는 타이머로 시작을 보장한다.
  let motionStarted = false;
  let motionFallback: number | undefined;
  const startMotion = () => {
    if (motionStarted) return;
    motionStarted = true;
    clearTimeout(motionFallback);
    if (generations.get(input) !== generation) { overlay.copies.delete(copy); copy.remove(); return; }
    for (const roll of rolls) {
      roll.node.classList.add('go');
      roll.node.style.width = `${roll.width}px`;
    }
    overlay.visualUntil = performance.now() + 280 + Math.max(0, ...rolls.map((roll) => roll.delay));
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
    setTimeout(() => { overlay.copies.delete(previous); previous.remove(); }, 160);
  }
  overlay.from = fromText;
  overlay.visualUntil = now + 48 + 280 + Math.max(0, ...rolls.map((roll) => roll.delay));

  const duration = 300;
  const started = performance.now();
  // 첫 프레임을 먼저 그려 작업중 배지·롤 레이어가 멈춰 보이지 않게 한 뒤 편집기 쓰기를 시작한다.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  if (generations.get(input) !== generation) return false;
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
  overlay: Overlay,
  input: HTMLElement,
  computed: EditorTextStyle,
  originalText: string,
  edits: InlineTransition[],
): { copy: HTMLDivElement; rolls: { node: HTMLSpanElement; width: number; delay: number }[] } {
  const copy = document.createElement('div'); copy.className = 'transition-copy';
  Object.assign(copy.style, {
    boxSizing: 'border-box', padding: computed.padding, border: computed.border,
    borderRadius: getComputedStyle(input).borderRadius,
    font: computed.font, letterSpacing: computed.letterSpacing, lineHeight: computed.lineHeight,
    color: computed.color, textAlign: computed.textAlign, textIndent: computed.textIndent,
    whiteSpace: input instanceof HTMLInputElement ? 'pre' : 'pre-wrap', overflowWrap: 'break-word',
    wordBreak: computed.wordBreak, direction: computed.direction, tabSize: computed.tabSize,
    transform: `translate(${-input.scrollLeft}px, ${-input.scrollTop}px)`,
  });
  overlay.layer.appendChild(copy);
  overlay.copies.add(copy);
  syncOverlayGeometry(input, overlay);

  const ordered = [...edits].sort((a, b) => a.start - b.start);
  let cursor = 0;
  const rolls: { node: HTMLSpanElement; width: number; delay: number }[] = [];
  ordered.forEach((edit) => {
    if (edit.start < cursor || edit.end > originalText.length) return;
    copy.append(document.createTextNode(originalText.slice(cursor, edit.start)));
    const roll = document.createElement('span'); roll.className = 'roll';
    const before = document.createElement('span'); before.className = 'before'; before.textContent = originalText.slice(edit.start, edit.end);
    const after = document.createElement('span'); after.className = 'after'; after.textContent = edit.replacement;
    roll.append(before, after); copy.append(roll);
    roll.style.height = `${parseFloat(computed.lineHeight) || parseFloat(computed.fontSize) * 1.4}px`;
    roll.style.width = `${before.getBoundingClientRect().width}px`;
    rolls.push({ node: roll, width: after.getBoundingClientRect().width, delay: 0 });
    cursor = edit.end;
  });
  copy.append(document.createTextNode(originalText.slice(cursor)));
  return { copy, rolls };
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
