// 전송 시에는 모달 확인 없이 설정된 방식으로 처리한 뒤 원래 전송을 이어 간다.

import { browser } from 'wxt/browser';
import type { Message } from '../../src/shared/messages';
import type { StatEntry } from '../../src/shared/stats';
import type { Settings } from '../../src/shared/types';
import { isDomainAllowlisted } from '../../src/shared/domain';
import { decisionKey, mapRange, planTransitionEdits } from '../../src/engine/transform';
import { buildAutomaticPlan } from '../../src/engine/automatic';
import { writeFailureMessage, isExtensionEditorWrite } from '../../src/adapters/editor-write';
import {
  SEND_CANDIDATE,
  canSendFrom,
  canSubmitFrom,
  deepActiveElement,
  findSendControl,
  isVisible,
  nearestTextEntry,
  queueEditorWrite,
  readEditorText,
  triggerSend,
  writeEditorText,
} from '../../src/adapters/editor';
import type { DocumentState, Draft } from './state';
import { analyze, analyzeSync } from './watcher';
import { showNotice } from './ui';

const L2_WAIT_LIMIT_MS = 1500;

type DraftRange = { type: string; start: number; end: number };

/** 기록·통계는 편집기가 아직 그 렌더 결과를 그대로 유지할 때만 유효하다. */
function activeDraft(input: HTMLElement, doc: DocumentState): Draft | null {
  const draft = doc.draft;
  return draft && readEditorText(input) === draft.renderedText ? draft : null;
}

/** Existing badge choices already transformed or explicitly kept by the user. */
function currentDraftRanges(input: HTMLElement, doc: DocumentState): DraftRange[] {
  const draft = activeDraft(input, doc);
  if (!draft) return [];
  return draft.detections.flatMap((detection) => draft.decisions.has(decisionKey(detection))
    ? [{ type: detection.type, ...mapRange(detection.start, detection.end, draft.edits) }]
    : []);
}

/** Previously applied badge actions count only while the editor still has their exact rendered result. */
function draftEntries(input: HTMLElement, doc: DocumentState): StatEntry[] {
  const draft = activeDraft(input, doc);
  if (!draft) return [];
  const out: StatEntry[] = [];
  for (const detection of draft.detections) {
    const choice = draft.decisions.get(decisionKey(detection));
    if (choice === 'mask' || choice === 'generalize') out.push({ type: detection.type, action: choice });
  }
  return out;
}

/** Only type and action are recorded; values, offsets, and text are never sent. */
function recordStats(settings: Settings, entries: StatEntry[]) {
  if (settings.statsPeriod === 'off' || entries.length === 0) return;
  const message = {
    target: 'background', kind: 'STATS_RECORD',
    entries: entries.map(({ type, action }) => ({ type, action })),
  } satisfies Message;
  browser.runtime.sendMessage(message).catch(() => {});
}

function waitForModel(work: Promise<void>): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(false), L2_WAIT_LIMIT_MS);
    work.then(() => { window.clearTimeout(timer); resolve(true); }, () => { window.clearTimeout(timer); resolve(true); });
  });
}

export function installSendHook(
  getState: (input: HTMLElement) => DocumentState | null,
  getInputs: () => HTMLElement[],
  getSettings: () => Settings,
) {
  let resuming = false;
  let busy = false;

  const finish = (resume: () => void) => {
    resuming = true;
    try { resume(); }
    finally { setTimeout(() => { resuming = false; }, 0); }
  };

  const handle = async (input: HTMLElement, event: Event, resume: () => void) => {
    const settings = getSettings();
    if (!settings.enabled || isDomainAllowlisted(location.hostname, settings.domainAllowlist)) return;

    const doc = getState(input);
    if (!doc || !isVisible(input)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) return;

    busy = true;
    let shouldResume = true;
    const sent: StatEntry[] = draftEntries(input, doc);
    try {
      // Resolve current L1/rule results and wait briefly for any missing local NER result.
      const modelWork = analyze(input, doc, true);
      const modelFinished = await waitForModel(modelWork);
      if (!modelFinished) {
        showNotice('정밀 검사가 아직 끝나지 않아 전송을 멈췄어요. 잠시 후 다시 보내 주세요.');
        shouldResume = false;
      } else {
        const alreadyHandled = currentDraftRanges(input, doc);
        const source = doc.text;
        const plan = buildAutomaticPlan(source, doc.detections, settings, alreadyHandled);
        if (plan.actions.length > 0) {
          sent.push(...plan.actions.map(({ detection, choice }) => ({ type: detection.type, action: choice })));
          if (plan.text === source) {
            showNotice('감지된 내용을 안전하게 바꾸지 못해 전송을 멈췄어요. 입력 내용을 확인해 주세요.');
            shouldResume = false;
          } else {
            const writeEdits = planTransitionEdits(source, source, plan.text, [], plan.edits);
            if (writeEdits === null) {
              showNotice('감지된 내용을 안전하게 바꾸지 못해 전송을 멈췄어요. 입력 내용을 확인해 주세요.');
              shouldResume = false;
              return;
            }
            // A send transaction starts from the current rendered text, so the old draft is no longer its base.
            doc.draft = null;
            let interruptedByUser = false;
            const onInput = (writeEvent: Event) => {
              if (writeEvent.isTrusted && !isExtensionEditorWrite(input)) interruptedByUser = true;
            };
            input.addEventListener('input', onInput, true);
            try {
              doc.pendingWrites += 1;
              const result = await queueEditorWrite(input, () => writeEditorText(
                input,
                plan.text,
                () => input.isConnected && !interruptedByUser,
                writeEdits,
                source,
              )).finally(() => { doc.pendingWrites -= 1; });
              if (!result.ok) {
                showNotice(interruptedByUser
                  ? '직접 입력한 내용을 우선해 전송을 멈췄어요.'
                  : writeFailureMessage(result.reason));
                shouldResume = false;
              } else {
                analyzeSync(input, doc);
              }
            } finally {
              input.removeEventListener('input', onInput, true);
            }
          }
        }
      }
    } catch {
      // Detection/runtime failures remain fail-open. A verified write failure is handled above.
    } finally {
      busy = false;
    }

    if (shouldResume) {
      recordStats(settings, sent);
      finish(resume);
      // 전송 뒤 사이트가 input 이벤트 없이 입력값을 비우는 경우에도 표시와 배지를 현재 텍스트에 맞춘다.
      window.setTimeout(() => {
        if (!input.isConnected || doc.pendingWrites > 0) return;
        if (readEditorText(input) !== (doc.draft?.renderedText ?? doc.text)) analyzeSync(input, doc);
      }, 0);
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (resuming || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    const input = nearestTextEntry(event.target, event.composedPath());
    if (!input || !canSendFrom(input)) return;
    // In multiline textareas, plain Enter is normally a line break. Preserve it unless the
    // element is explicitly single-line or the user invoked the common Ctrl/Meta+Enter send form.
    if (input instanceof HTMLTextAreaElement && input.rows > 1 && !event.ctrlKey && !event.metaKey) return;
    void handle(input, event, () => triggerSend(input));
  };

  const onSubmit = (event: Event) => {
    if (resuming) return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const focused = nearestTextEntry(deepActiveElement());
    const inForm = getInputs().filter((el) => form.contains(el) && readEditorText(el).trim() !== '');
    const input = focused && inForm.includes(focused) ? focused : inForm[0];
    if (!input) return;
    void handle(input, event, () => {
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.submit();
    });
  };

  const onClick = (event: MouseEvent) => {
    if (resuming || !event.isTrusted) return;
    const target = event.composedPath().find((node): node is Element => node instanceof Element) ?? null;
    const button = target?.closest<HTMLElement>(SEND_CANDIDATE);
    if (!button) return;
    const focused = nearestTextEntry(deepActiveElement());
    // form 밖의 textarea·input도 같은 영역의 전송 버튼 클릭이면 가로챈다.
    const inputs = getInputs().filter((el) => isVisible(el) && canSubmitFrom(el));
    const ordered = focused ? [focused, ...inputs.filter((el) => el !== focused)] : inputs;
    const input = ordered.find((el) => findSendControl(el) === button);
    if (!input) return;
    void handle(input, event, () => button.click());
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('submit', onSubmit, true);
}
