// 설계 문서 5-2 전송 가로채기
// - 입력창을 사이트별 셀렉터로 찾지 않고, 이벤트가 발생한 편집기에서 판단한다
// - window capture 단계에서 사이트 로직보다 먼저 받는다
// - 캐시 조회 → 탐지 0건이면 통과, 있으면 확인 팝업
// - fail-open: 오류가 나면 전송을 막지 않는다

import { browser } from 'wxt/browser';
import type { Message } from '../../src/shared/messages';
import type { StatEntry } from '../../src/shared/stats';
import type { Settings } from '../../src/shared/types';
import { isDomainAllowlisted } from '../../src/shared/domain';
import { decisionKey, renderPlan, type DecisionMap } from '../../src/engine/transform';
import { judge } from '../../src/engine';
import {
  SEND_CANDIDATE,
  canSendFrom,
  findSendControl,
  isVisible,
  nearestTextEntry,
  queueEditorWrite,
  readEditorText,
  triggerSend,
  writeEditorText,
} from '../../src/adapters/editor';
import type { DocumentState } from './state';
import { analyze, analyzeSync } from './watcher';
import { showConfirm, showNotice } from './ui';

const L2_TIMEOUT_MS = 250; // 전송 지연 목표 300ms 내에서 모델 응답을 기다리는 상한

/**
 * 전송 직전에 배지·단축키로 이미 처리해 둔 항목. 입력창 글자가 확장이 쓴 결과 그대로일 때만 센다.
 * (사용자가 그 뒤에 직접 고쳤으면 무엇이 남았는지 알 수 없으므로 세지 않는다)
 */
function draftEntries(input: HTMLElement, doc: DocumentState): StatEntry[] {
  const draft = doc.draft;
  if (!draft || readEditorText(input) !== draft.renderedText) return [];
  const out: StatEntry[] = [];
  for (const d of draft.detections) {
    const choice = draft.decisions.get(decisionKey(d));
    if (choice === 'mask' || choice === 'generalize') out.push({ type: d.type, action: choice });
  }
  return out;
}

/** 종류·처리 방식만 보낸다. 값(text)·위치·문장은 보내지 않는다. */
function recordStats(settings: Settings, entries: StatEntry[]) {
  if (!settings.statsEnabled || entries.length === 0) return;
  const message = {
    target: 'background', kind: 'STATS_RECORD',
    entries: entries.map(({ type, action }) => ({ type, action })),
  } satisfies Message;
  browser.runtime.sendMessage(message).catch(() => {});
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
    try {
      resume();
    } finally {
      setTimeout(() => { resuming = false; }, 0);
    }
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
    // 이번 전송에서 처리된 항목(개수 통계용). 확인 창을 거치기 전에 미리 처리한 것부터 담는다.
    const sent: StatEntry[] = draftEntries(input, doc);
    try {
      // 캐시에 없는 변경분만 검사. L2는 타임아웃까지만 기다린다 (strict 모드면 끝까지)
      const work = analyze(input, doc, true);
      if (settings.strictMode) await work;
      else await Promise.race([work, new Promise((r) => setTimeout(r, L2_TIMEOUT_MS))]);

      const targets = doc.detections.filter((d) => judge(d, settings.alertLevel, doc.isBlocklisted()) === 'popup');
      if (targets.length > 0) {
        const choices = await showConfirm(targets, { l2Incomplete: doc.pendingL2, defaultAction: settings.defaultAction });
        if (!choices) {
          shouldResume = false; // 취소: 전송하지 않음
        } else {
          // 대화창을 보는 동안 글자가 바뀌었을 수 있으면 지금 텍스트를 다시 기준으로 삼는다.
          if (readEditorText(input) !== doc.text) analyzeSync(input, doc);
          const decisions: DecisionMap = new Map(
            choices.map(({ detection, choice }) => [decisionKey(detection), choice]),
          );
          const plan = renderPlan(doc.text, doc.detections, decisions, doc.replacements);
          if (plan.text !== doc.text) {
            doc.draft = null; // 전송 시점의 결과가 새 기준이 된다
            const ok = await queueEditorWrite(input, () => writeEditorText(input, plan.text));
            if (!ok) {
              // 바꾼 글자가 입력창에 제대로 안 들어감 → 원문이 나갈 수 있으므로 전송하지 않는다
              showNotice('입력창을 바꾸지 못했어요. 직접 수정한 뒤 다시 보내 주세요.');
              shouldResume = false;
            } else {
              // 치환 후 재검사: 그대로 두기로 한 항목 말고 남은 게 있으면 다시 확인받는다
              await analyze(input, doc);
              const kept = new Map<string, number>();
              for (const c of choices) {
                if (c.choice === 'keep') kept.set(c.detection.text, (kept.get(c.detection.text) ?? 0) + 1);
              }
              const left = doc.detections.filter((d) => {
                if (judge(d, settings.alertLevel, doc.isBlocklisted()) !== 'popup') return false;
                const remaining = kept.get(d.text) ?? 0;
                if (remaining > 0) { kept.set(d.text, remaining - 1); return false; }
                return true;
              });
              if (left.length > 0) {
                showNotice(`아직 민감 정보 ${left.length}개가 남아 있어요. 확인 후 다시 보내 주세요.`);
                shouldResume = false;
              }
            }
          }
          for (const { detection, choice } of choices) sent.push({ type: detection.type, action: choice });
        }
      }
    } catch {
      // fail-open: 탐지 실패가 전송을 막으면 안 된다
      // TODO: 확장 아이콘에 "보호 일시 중지" 표시
    } finally {
      busy = false;
    }

    if (shouldResume) {
      recordStats(settings, sent);
      finish(resume);
    }
  };

  // Enter: form 안이거나 contenteditable 채팅 편집기일 때만 전송으로 본다.
  // (form 밖 input·textarea 의 Enter 는 검색·줄바꿈이므로 건드리지 않는다)
  const onKeyDown = (e: KeyboardEvent) => {
    if (resuming || e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    const input = nearestTextEntry(e.target);
    if (!input || !canSendFrom(input)) return;
    void handle(input, e, () => triggerSend(input));
  };

  // form 제출: 입력창에서 시작하지 않은 제출(전송 버튼, 스크립트)도 여기서 잡는다.
  const onSubmit = (e: Event) => {
    if (resuming) return;
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;

    // 포커스가 있는 입력창을 우선하고, 없으면 form 안에서 내용이 있는 첫 입력창을 쓴다.
    const focused = nearestTextEntry(document.activeElement);
    const inForm = getInputs().filter((el) => form.contains(el) && readEditorText(el).trim() !== '');
    const input = focused && inForm.includes(focused) ? focused : inForm[0];
    if (!input) return;

    void handle(input, e, () => {
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.submit();
    });
  };

  // 전송 버튼 클릭: 버튼이 어느 편집기의 전송 컨트롤인지 구조로 확인한다.
  const onClick = (e: MouseEvent) => {
    if (resuming || !e.isTrusted) return;
    const target = e.target instanceof Element ? e.target : null;
    const btn = target?.closest<HTMLElement>(SEND_CANDIDATE);
    if (!btn) return;

    const focused = nearestTextEntry(document.activeElement);
    const inputs = getInputs().filter((el) => isVisible(el) && canSendFrom(el));
    const ordered = focused ? [focused, ...inputs.filter((el) => el !== focused)] : inputs;
    const input = ordered.find((el) => findSendControl(el) === btn);
    if (!input) return;
    void handle(input, e, () => btn.click());
  };

  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('submit', onSubmit, true);
}
