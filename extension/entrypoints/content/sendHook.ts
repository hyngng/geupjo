// 설계 문서 5-2 전송 가로채기
// - 입력창을 사이트별 셀렉터로 찾지 않고, 이벤트가 발생한 편집기에서 판단한다
// - window capture 단계에서 사이트 로직보다 먼저 받는다
// - 캐시 조회 → 탐지 0건이면 통과, 있으면 확인 팝업
// - fail-open: 오류가 나면 전송을 막지 않는다

import { browser } from 'wxt/browser';
import type { Message } from '../../src/shared/messages';
import type { Settings } from '../../src/shared/types';
import { applyChoices } from '../../src/engine/transform';
import { judge } from '../../src/engine';
import {
  SEND_CANDIDATE,
  canSendFrom,
  findSendControl,
  isVisible,
  nearestTextEntry,
  readEditorText,
  triggerSend,
  writeEditorText,
} from '../../src/adapters/editor';
import type { DocumentState } from './state';
import { analyze } from './watcher';
import { showConfirm, showNotice } from './ui';

const L2_TIMEOUT_MS = 400; // 설계 문서 9장 타임아웃 정책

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
    if (!settings.enabled || settings.domainAllowlist.includes(location.hostname)) return;

    const doc = getState(input);
    if (!doc || !isVisible(input)) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) return;

    busy = true;
    let shouldResume = true;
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
          const next = applyChoices(doc.text, choices, doc.replacements);
          if (next !== doc.text) {
            const ok = await writeEditorText(input, next);
            if (!ok) {
              // 바꾼 글자가 입력창에 제대로 안 들어감 → 원문이 나갈 수 있으므로 전송하지 않는다
              showNotice('입력창을 바꾸지 못했어요. 직접 수정한 뒤 다시 보내 주세요.');
              shouldResume = false;
            } else {
              // 치환 후 재검사 (PRD 7.2): 남은 개인정보가 있으면 다시 확인받는다
              await analyze(input, doc);
              const left = doc.detections
                .filter((d) => judge(d, settings.alertLevel, doc.isBlocklisted()) === 'popup')
                .filter((d) => !choices.some((c) => c.choice === 'keep' && c.detection.text === d.text));
              if (left.length > 0) {
                showNotice(`아직 개인정보 ${left.length}개가 남아 있어요. 확인 후 다시 보내 주세요.`);
                shouldResume = false;
              }
            }
          }

          if (shouldResume) {
            for (const c of choices) {
              if (c.choice === 'keep') continue;
              browser.runtime.sendMessage({
                target: 'background', kind: 'LOG_PROTECTION',
                domain: location.hostname, type: c.detection.type, action: c.choice,
              } satisfies Message).catch(() => {});
            }
          }
        }
      }
    } catch {
      // fail-open: 탐지 실패가 전송을 막으면 안 된다
      // TODO: 확장 아이콘에 "보호 일시 중지" 표시
    } finally {
      busy = false;
    }

    if (shouldResume) finish(resume);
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
