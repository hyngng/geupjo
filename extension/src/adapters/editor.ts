// 입력이 가능한 요소를 사이트와 무관하게 찾는다.
// 사이트별 입력창 셀렉터는 두지 않는다. 사이트가 DOM 을 바꾸거나 로그인 화면을 갈아끼워도 규칙은 그대로다.
//
// - 입력 후보: textarea, 글자를 받는 input, contenteditable 호스트
// - 전송 후보: form 의 submit, 없으면 편집기와 같은 영역(composer)의 마지막 보이는 버튼

import { diffEdits, type InlineTransition } from '../engine/transform';
import { writeEditorPlan, type WriteResult } from './editor-write';

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', 'password', 'number']);
export const SEND_CANDIDATE = 'button, [role="button"], input[type="submit"], input[type="button"]';

/** 같은 편집기에 대한 writes를 순서대로 실행한다. 전환 애니메이션과 전송 치환이 겹치지 않게 한다. */
const writeQueues = new WeakMap<HTMLElement, Promise<unknown>>();
export function queueEditorWrite<T>(el: HTMLElement, job: () => Promise<T>): Promise<T> {
  const previous = writeQueues.get(el) ?? Promise.resolve();
  const next = previous.then(job, job);
  writeQueues.set(el, next.then(() => {}, () => {}));
  return next;
}

/**
 * 글자를 입력할 수 있는 요소인가. 숨김·비활성 여부는 보지 않는다.
 * contenteditable 은 자식에게 상속되므로, 실제 편집기인 호스트(속성을 가진 요소)만 인정한다.
 */
export function isTextEntryElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el instanceof HTMLTextAreaElement) return !el.disabled && !el.readOnly;
  if (el instanceof HTMLInputElement) return TEXT_INPUT_TYPES.has(el.type) && !el.disabled && !el.readOnly;
  return el.isContentEditable && el.hasAttribute('contenteditable');
}

export function isVisible(el: HTMLElement): boolean {
  if (!el.isConnected) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden' && style.visibility !== 'collapse';
}

/** 화면에 보이는 입력 요소를 모두 모은다. 중첩된 contenteditable 자식은 제외한다. */
export function collectTextEntries(root: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('textarea, input, [contenteditable]')) {
    if (!isTextEntryElement(el) || !isVisible(el) || isNestedEntry(el)) continue;
    out.push(el);
  }
  return out;
}

function isNestedEntry(el: HTMLElement): boolean {
  const parent = el.parentElement?.closest('[contenteditable]');
  return !!parent && parent !== el && (parent as HTMLElement).isContentEditable;
}

/** 이벤트가 발생한 노드에서 가장 가까운 편집기를 찾는다 (ProseMirror 내부 노드 → 편집기 루트). */
export function nearestTextEntry(node: EventTarget | null): HTMLElement | null {
  let el = node instanceof Element ? node : null;
  while (el) {
    if (isTextEntryElement(el)) return el;
    el = el.parentElement;
  }
  return null;
}

export function readEditorText(el: HTMLElement): string {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value;
  return el.innerText ?? el.textContent ?? '';
}

/** A validated edit transaction. DOM editors are changed only in the planned ranges. */
export function writeEditorText(
  el: HTMLElement,
  text: string,
  canWrite: () => boolean = () => true,
  edits: InlineTransition[] = diffEdits(readEditorText(el), text),
  source: string = readEditorText(el),
): Promise<WriteResult> {
  return writeEditorPlan(el, text, source, edits, canWrite);
}

function countEntries(node: Element): number {
  let count = 0;
  for (const el of node.querySelectorAll<HTMLElement>('textarea, input, [contenteditable]')) {
    if (isTextEntryElement(el) && isVisible(el)) count++;
  }
  return count;
}

/** 편집기를 감싼 전송 영역. form 이 있으면 form, 없으면 편집기 하나와 버튼을 함께 가진 가장 가까운 조상. */
export function composerRoot(input: HTMLElement): HTMLElement {
  const form = input.closest('form');
  if (form) return form;

  let node = input.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    if (node.querySelector(SEND_CANDIDATE) && countEntries(node) === 1) return node;
    node = node.parentElement;
  }
  return input.parentElement ?? input;
}

/**
 * 전송 컨트롤을 구조로 찾는다.
 * 1) form 안의 submit 은 숨겨져 있어도 전송 버튼이다 (ChatGPT 비로그인 화면).
 * 2) form 이 없으면 편집기와 같은 영역에서 마지막으로 보이는, 메뉴를 열지 않는 버튼 (Gemini 등).
 */
export function findSendControl(input: HTMLElement): HTMLElement | null {
  const root = composerRoot(input);
  const submit = root.querySelector<HTMLElement>('button[type="submit"], input[type="submit"]');
  if (submit) return submit;

  const candidates = [...root.querySelectorAll<HTMLElement>(SEND_CANDIDATE)].filter(
    (el) => isVisible(el) && !el.hasAttribute('aria-haspopup') && !el.contains(input),
  );
  return candidates.length > 0 ? candidates[candidates.length - 1]! : null;
}

/**
 * Enter 로 전송될 수 있는 편집기인가.
 * - form 안이면 Enter 가 제출로 이어질 수 있다
 * - form 밖에서는 contenteditable 채팅 편집기만 전송으로 본다
 *   (한 줄 input 의 Enter 는 검색·줄바꿈일 수 있어 건드리지 않는다)
 */
export function canSendFrom(input: HTMLElement): boolean {
  if (input.closest('form')) return true;
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) return false;
  return findSendControl(input) !== null;
}

/** 원래 전송을 이어 간다. 보이는 버튼은 클릭하고, 숨은 submit 이면 form 을 제출한다. */
export function triggerSend(input: HTMLElement): void {
  const control = findSendControl(input);
  if (control && isVisible(control)) {
    control.click();
    return;
  }
  const form = input.closest('form');
  if (form) {
    if (typeof form.requestSubmit === 'function') form.requestSubmit(control);
    else form.submit();
    return;
  }
  control?.click();
}
