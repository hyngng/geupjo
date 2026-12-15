import type { InlineTransition } from '../engine/transform';

export type WriteFailure =
  | 'editor-unavailable' | 'interrupted-by-input' | 'source-diverged' | 'invalid-plan'
  | 'range-unavailable' | 'selection-unavailable' | 'selection-not-synced'
  | 'editor-rejected' | 'partial-write';
export type WriteResult = { ok: true; appliedCount: number } | { ok: false; reason: WriteFailure; appliedCount: number };
const failure = (reason: WriteFailure, appliedCount = 0): WriteResult => ({ ok: false, reason, appliedCount });
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const extensionWriting = new WeakSet<HTMLElement>();
export const isExtensionEditorWrite = (element: HTMLElement) => extensionWriting.has(element);

export function writeFailureMessage(reason: WriteFailure): string {
  switch (reason) {
    case 'editor-unavailable': return '입력창이 바뀌거나 닫혀 처리를 멈췄어요. 입력창을 다시 선택해 주세요.';
    case 'interrupted-by-input': return '직접 입력한 내용을 우선해 처리를 취소했어요.';
    case 'source-diverged': return '처리 중 입력 내용이 달라져 변경하지 않았어요. 현재 내용을 다시 검사해 주세요.';
    case 'invalid-plan': return '바꿀 위치를 안전하게 확인하지 못했어요. 다시 검사한 뒤 시도해 주세요.';
    case 'range-unavailable': return '편집기에서 바꿀 글자 위치를 찾지 못했어요. 입력창을 다시 선택해 주세요.';
    case 'selection-unavailable': return '편집기의 선택 영역을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';
    case 'selection-not-synced': return '사이트 편집기가 선택 위치를 반영하지 않았어요. 잠시 후 다시 시도해 주세요.';
    case 'editor-rejected': return '사이트 편집기가 변경을 반영하지 않았어요. 입력 내용을 확인한 뒤 다시 시도해 주세요.';
    case 'partial-write': return '일부 변경을 안전하게 되돌리지 못했어요. 입력 내용을 확인하고 직접 정리해 주세요.';
  }
}

/** Normalize only browser line endings and non-breaking spaces; preserve meaningful whitespace. */
function canonical(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[\u00a0\u2007\u202f]/g, ' ');
}

function applyEdits(text: string, edits: InlineTransition[]): string {
  let out = '';
  let cursor = 0;
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    out += text.slice(cursor, edit.start) + edit.replacement;
    cursor = edit.end;
  }
  return out + text.slice(cursor);
}

function validEdits(source: string, target: string, edits: InlineTransition[]): boolean {
  let cursor = 0;
  for (const edit of edits) {
    if (!Number.isInteger(edit.start) || !Number.isInteger(edit.end) || edit.start < cursor ||
        edit.end < edit.start || edit.end > source.length || edit.start === edit.end) return false;
    cursor = edit.end;
  }
  return edits.length > 0 && canonical(applyEdits(source, edits)) === canonical(target);
}

export function validateWritePlan(source: string, target: string, edits: InlineTransition[]): boolean {
  return validEdits(source, target, edits);
}

type TextNodePosition = { node: Text; textStart: number; nodeStart: number; len: number };

/** Map rendered innerText offsets to text nodes without flattening or rewriting editor markup. */
function mapTextNodes(element: HTMLElement, text: string): TextNodePosition[] {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const positions: TextNodePosition[] = [];
  let cursor = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent ?? '';
    if (!value) continue;
    if (!value.trim()) {
      if (text.startsWith(value, cursor)) {
        positions.push({ node: node as Text, textStart: cursor, nodeStart: 0, len: value.length });
        cursor += value.length;
      }
      continue;
    }
    let visible = value;
    let nodeStart = 0;
    let at = text.indexOf(visible, cursor);
    if (at < 0 || !/^\s*$/.test(text.slice(cursor, at))) {
      visible = value.trim();
      nodeStart = value.indexOf(visible);
      at = text.indexOf(visible, cursor);
      if (at < 0 || !/^\s*$/.test(text.slice(cursor, at))) continue;
    }
    positions.push({ node: node as Text, textStart: at, nodeStart, len: visible.length });
    cursor = at + visible.length;
  }
  return positions;
}

function textRange(element: HTMLElement, positions: TextNodePosition[], start: number, end: number): Range | null {
  if (end < start) return null;
  const range = element.ownerDocument.createRange();
  let started = false;
  for (const position of positions) {
    const boundary = position.textStart + position.len;
    if (!started && start < boundary) {
      range.setStart(position.node, position.nodeStart + Math.max(0, start - position.textStart));
      started = true;
    }
    if (started && end <= boundary) {
      range.setEnd(position.node, position.nodeStart + Math.max(0, end - position.textStart));
      return range;
    }
  }
  if (!started && start === 0 && positions.length === 0 && end === 0) {
    range.selectNodeContents(element); range.collapse(true); return range;
  }
  return null;
}

/** Resolve offsets from readText()/innerText to the actual DOM range used by both writes and highlights. */
export function createContentEditableRange(element: HTMLElement, start: number, end: number): Range | null {
  const text = readText(element);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length) return null;
  return textRange(element, mapTextNodes(element, text), start, end);
}

function sameRangeSelection(element: HTMLElement, start: number, end: number, expected: string, positions: TextNodePosition[]): boolean {
  const selection = element.ownerDocument.getSelection();
  if (!selection || selection.rangeCount !== 1) return false;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) return false;
  if (range.toString() !== expected) return false;
  const offset = (node: Node, nodeOffset: number): number | null => {
    const item = positions.find((candidate) => candidate.node === node);
    if (!item) return null;
    return item.textStart + Math.max(0, Math.min(item.len, nodeOffset - item.nodeStart));
  };
  const actualStart = offset(range.startContainer, range.startOffset);
  const actualEnd = offset(range.endContainer, range.endOffset);
  return actualStart === start && actualEnd === end;
}

function waitForSelection(element: HTMLElement, start: number, end: number, expected: string): Promise<boolean> {
  return new Promise((resolve) => {
    const doc = element.ownerDocument;
    let settled = false;
    const positions = mapTextNodes(element, readText(element));
    const check = () => sameRangeSelection(element, start, end, expected, positions);
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true; window.clearTimeout(timer); doc.removeEventListener('selectionchange', changed); resolve(value);
    };
    const changed = () => { if (check()) finish(true); };
    const timer = window.setTimeout(() => finish(check()), 40);
    doc.addEventListener('selectionchange', changed);
    changed();
  });
}

async function waitForText(element: HTMLElement, target: string, canWrite: () => boolean, timeoutMs = 400): Promise<boolean> {
  if (!canWrite()) return false;
  if (canonical(readText(element)) === canonical(target)) return true;
  return new Promise((resolve) => {
    let settled = false;
    const observer = new MutationObserver(check);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    const onInput = () => check();
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true; window.clearTimeout(timer); observer.disconnect(); element.removeEventListener('input', onInput); resolve(ok);
    };
    function check() {
      if (!canWrite()) return finish(false);
      if (canonical(readText(element)) === canonical(target)) finish(true);
    }
    observer.observe(element, { subtree: true, childList: true, characterData: true });
    element.addEventListener('input', onInput);
    check();
  });
}

function readText(element: HTMLElement): string {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
    ? element.value : element.innerText ?? element.textContent ?? '';
}

async function replaceContentEditable(
  element: HTMLElement, edit: InlineTransition, expectedSource: string, canWrite: () => boolean,
): Promise<WriteFailure | null> {
  if (!canWrite()) return 'interrupted-by-input';
  const current = readText(element);
  if (canonical(current) !== canonical(expectedSource)) return 'source-diverged';
  const positions = mapTextNodes(element, current);
  const range = textRange(element, positions, edit.start, edit.end);
  if (!range) return 'range-unavailable';
  const expectedFragment = current.slice(edit.start, edit.end);
  const selection = element.ownerDocument.getSelection();
  if (!selection) return 'selection-unavailable';
  element.focus({ preventScroll: true });
  selection.removeAllRanges(); selection.addRange(range);
  if (!await waitForSelection(element, edit.start, edit.end, expectedFragment)) return 'selection-not-synced';
  if (!canWrite()) return 'interrupted-by-input';

  // Insert escaped text through the editor command so frameworks receive their native edit event,
  // while formatting and surrounding blocks stay intact.
  const escaped = edit.replacement.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let inserted = false;
  extensionWriting.add(element);
  try { inserted = element.ownerDocument.execCommand('insertHTML', false, escaped); } catch { /* fallback below */ }
  finally { extensionWriting.delete(element); }
  const expected = applyEdits(current, [edit]);
  if (await waitForText(element, expected, canWrite, inserted ? 400 : 40)) return null;
  if (canonical(readText(element)) !== canonical(current)) return 'editor-rejected';
  if (!canWrite()) return 'interrupted-by-input';

  const nextRange = textRange(element, mapTextNodes(element, current), edit.start, edit.end);
  if (!nextRange) return 'range-unavailable';
  const fallbackSelection = element.ownerDocument.getSelection();
  if (!fallbackSelection) return 'selection-unavailable';
  fallbackSelection.removeAllRanges(); fallbackSelection.addRange(nextRange);
  if (!sameRangeSelection(element, edit.start, edit.end, expectedFragment, mapTextNodes(element, current))) return 'selection-not-synced';
  const data = new DataTransfer(); data.setData('text/plain', edit.replacement);
  extensionWriting.add(element);
  try { element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })); }
  catch { return 'editor-rejected'; }
  finally { extensionWriting.delete(element); }
  if (await waitForText(element, expected, canWrite)) return null;
  return canWrite() ? (inserted ? 'editor-rejected' : 'editor-rejected') : 'interrupted-by-input';
}

async function writeContentEditable(
  element: HTMLElement, target: string, edits: InlineTransition[], source: string, canWrite: () => boolean,
): Promise<WriteResult> {
  if (!validEdits(source, target, edits)) return failure('invalid-plan');
  if (edits.some((edit) => /[\r\n]/.test(source.slice(edit.start, edit.end)) || /[\r\n]/.test(edit.replacement))) return failure('invalid-plan');
  if (canonical(readText(element)) !== canonical(source)) return failure('source-diverged');
  const applied: { start: number; replacement: string; original: string; deltaBefore: number }[] = [];
  let delta = 0;
  for (const edit of edits) {
    if (!canWrite()) return failure('interrupted-by-input', applied.length);
    const expected = applyEdits(source, applied.map((item) => ({
      start: item.start, end: item.start + item.original.length, replacement: item.replacement,
    })));
    if (canonical(readText(element)) !== canonical(expected)) {
      const restored = await rollbackContentEditable(element, applied, source, canWrite);
      return failure(restored ? 'source-diverged' : 'partial-write', applied.length);
    }
    const liveEdit = { ...edit, start: edit.start + delta, end: edit.end + delta };
    const original = source.slice(edit.start, edit.end);
    const reason = await replaceContentEditable(element, liveEdit, expected, canWrite);
    if (reason) {
      if (reason === 'interrupted-by-input' || !canWrite()) return failure('interrupted-by-input', applied.length);
      const restored = await rollbackContentEditable(element, applied, source, canWrite);
      return failure(restored ? reason : 'partial-write', applied.length);
    }
    applied.push({ start: edit.start, replacement: edit.replacement, original, deltaBefore: delta });
    delta += edit.replacement.length - original.length;
  }
  if (canonical(readText(element)) !== canonical(target)) {
    const restored = await rollbackContentEditable(element, applied, source, canWrite);
    return failure(restored ? 'editor-rejected' : 'partial-write', applied.length);
  }
  return { ok: true, appliedCount: applied.length };
}

async function rollbackContentEditable(
  element: HTMLElement, applied: { start: number; replacement: string; original: string; deltaBefore: number }[],
  source: string, canWrite: () => boolean,
): Promise<boolean> {
  for (const item of [...applied].reverse()) {
    if (!canWrite()) return false;
    const start = item.start + item.deltaBefore;
    const current = readText(element);
    const edit = { start, end: start + item.replacement.length, replacement: item.original };
    const reason = await replaceContentEditable(element, edit, current, canWrite);
    if (reason) return false;
  }
  return canonical(readText(element)) === canonical(source);
}

async function writeTextControl(
  element: HTMLInputElement | HTMLTextAreaElement, target: string, edits: InlineTransition[], source: string, canWrite: () => boolean,
): Promise<WriteResult> {
  if (!validEdits(source, target, edits)) return failure('invalid-plan');
  const before = element.value;
  if (canonical(before) !== canonical(source)) return failure('source-diverged');
  if (!canWrite()) return failure('interrupted-by-input');
  try {
    let shift = 0;
    const ordered = [...edits].sort((a, b) => a.start - b.start);
    for (const edit of ordered) {
      const start = edit.start + shift;
      element.setRangeText(edit.replacement, start, edit.end + shift, 'preserve');
      shift += edit.replacement.length - (edit.end - edit.start);
    }
    const data = ordered.map((edit) => edit.replacement).join('');
    extensionWriting.add(element);
    try {
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } finally { extensionWriting.delete(element); }
    await wait(40);
    if (canWrite() && canonical(element.value) === canonical(target)) return { ok: true, appliedCount: ordered.length };
  } catch { /* controlled-input fallback */ }
  if (!canWrite()) return failure('interrupted-by-input');
  const proto = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  try {
    setter?.call(element, target);
    if (!setter) element.value = target;
    extensionWriting.add(element);
    try {
      element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: target }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } finally { extensionWriting.delete(element); }
    await wait(50);
  } catch { /* report below */ }
  if (canWrite() && canonical(element.value) === canonical(target)) return { ok: true, appliedCount: edits.length };
  if (canWrite()) {
    setter?.call(element, before);
    if (!setter) element.value = before;
    extensionWriting.add(element);
    try { element.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText', data: before })); }
    finally { extensionWriting.delete(element); }
    return failure(canonical(element.value) === canonical(before) ? 'editor-rejected' : 'partial-write', edits.length);
  }
  return failure('interrupted-by-input', edits.length);
}

export async function writeEditorPlan(
  element: HTMLElement, target: string, source: string, edits: InlineTransition[], canWrite: () => boolean,
): Promise<WriteResult> {
  if (!element.isConnected) return failure('editor-unavailable');
  if (!canWrite()) return failure('interrupted-by-input');
  if (canonical(readText(element)) === canonical(target)) return { ok: true, appliedCount: 0 };
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return writeTextControl(element, target, edits, source, canWrite);
  }
  if (!element.isContentEditable) return failure('editor-unavailable');
  return writeContentEditable(element, target, edits, source, canWrite);
}
