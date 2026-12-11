// 설계 문서 4장 흐름 A(입력 중 선검사) + B(전송 경로)를 연결하는 진입점

import { browser } from 'wxt/browser';
import { SUPPORTED_SITES } from '../../src/shared/sites';
import { findAdapter } from '../../src/adapters';
import { collectTextEntries, nearestTextEntry, readEditorText, writeEditorText } from '../../src/adapters/editor';
import { getExceptions, getSettings } from '../../src/shared/storage';
import type { DetectionCountResponse, Message } from '../../src/shared/messages';
import type { Detection, Settings } from '../../src/shared/types';
import { DocumentState } from './state';
import { analyze, analyzeSync, watchInput } from './watcher';
import { installSendHook } from './sendHook';
import { clearHighlights, renderHighlights } from './highlight';
import { removeBadge, showNotice, transitionEditorText, updateBadge, type BadgeView } from './ui';
import { decisionKey, diffEdits, mapRange, recordPlan, renderPlan, type Choice } from '../../src/engine/transform';
import { startRestore } from './restore';
import { sendToBackground } from './runtime';

export default defineContentScript({
  matches: SUPPORTED_SITES,
  runAt: 'document_idle',

  async main() {
    if (!findAdapter()) return;

    let settings: Settings = await getSettings();
    const exceptions = await getExceptions();
    // 화면에 있는 입력 요소마다 상태를 따로 둔다 (글자·탐지 결과·치환 맵이 서로 섞이지 않게)
    const states = new Map<HTMLElement, DocumentState>();

    browser.runtime.onMessage.addListener((msg: Message) => {
      if (msg.target === 'content' && msg.kind === 'GET_DETECTION_COUNT') {
        let count = 0;
        for (const doc of states.values()) count += doc.visibleDetections().length;
        return { count } satisfies DetectionCountResponse;
      }
      if (msg.target === 'content' && msg.kind === 'SETTINGS_CHANGED') {
        settings = msg.settings;
        for (const doc of states.values()) doc.settings = settings;
      }
    });

    let lastCount = -1;
    const reportCount = () => {
      let count = 0;
      for (const [input, doc] of states) {
        if (input.isConnected) count += doc.visibleDetections().length;
      }
      if (count === lastCount) return;
      lastCount = count;
      // 확장을 새로고침하면 열린 탭의 예전 스크립트는 연결이 끊긴다. 그때 바로 부르면
      // "Extension context invalidated" 가 동기적으로 던져지므로 runtime.ts 를 거친다
      void sendToBackground({ target: 'background', kind: 'DETECTION_COUNT', count });
    };

    // 설정 화면·팝업에서 바꾼 값을 새로고침 없이 반영한다. (새 권한 없음)
    browser.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || (!changes.settings && !changes.exceptions)) return;
      void Promise.all([getSettings(), getExceptions()])
        .then(([next, nextExceptions]) => {
          settings = next;
          for (const [input, doc] of states) {
            doc.settings = next;
            doc.exceptions = nextExceptions;
            doc.cache.clear(); // 종류·강도가 바뀌면 문장별 캐시를 다시 만든다
            doc.draft = null;  // 예전 선택은 새 설정에 맞지 않으므로 버린다
          }
          if (!next.enabled) {
            for (const doc of states.values()) doc.detections = [];
            clearHighlights();
          } else {
            for (const [input, doc] of states) void analyze(input, doc);
          }
          for (const [input, doc] of states) refreshUI(input, doc);
          reportCount();
        })
        .catch(() => {});
    });

    /** 배지에 보여 줄 상태. 선택 중에는 기준 텍스트의 항목을, 그 외에는 현재 텍스트의 항목을 쓴다. */
    const viewFor = (doc: DocumentState): BadgeView => {
      const draft = doc.draft;
      const items = doc.visibleDetections();
      if (draft) {
        const choices = draft.detections.map((d) => draft.decisions.get(decisionKey(d)) ?? 'keep');
        const first = choices[0];
        return {
          items: draft.detections,
          count: items.length, // 화면에 남은 민감 정보 수. 원문으로 되돌리면 다시 1이 된다
          hasChanges: true,
          choice: first && choices.every((c) => c === first) ? first : 'mixed',
          toRendered: (start: number, end: number) => mapRange(start, end, draft.edits),
          choiceOf: (d) => draft.decisions.get(decisionKey(d)) ?? 'keep',
        };
      }
      return { items, count: items.length, hasChanges: false, choice: 'keep' };
    };

    const refreshUI = (input: HTMLElement, doc: DocumentState) => {
      const view = viewFor(doc);
      const draft = doc.draft;
      if (draft) {
        const highlighted = draft.detections.map((d) => {
          const range = mapRange(d.start, d.end, draft.edits);
          return { ...d, ...range };
        });
        const processed = draft.detections
          .filter((d) => {
            const choice = draft.decisions.get(decisionKey(d));
            return choice === 'mask' || choice === 'generalize';
          })
          .map((d) => ({ ...d, ...mapRange(d.start, d.end, draft.edits) }));
        // 위치는 doc.text(innerText) 기준. 처리한(마스킹·일반화) 구간은 초록으로 표시
        renderHighlights(input, highlighted, doc.text, processed);
      } else {
        renderHighlights(input, doc.visibleDetections(), doc.text);
      }
      updateBadge(input, view.items, makeChoiceHandler(input, doc), view);
      reportCount();
    };

    /** 선택을 바꾸면 항상 기준 텍스트에서 다시 렌더한다. 되돌리기 저널은 없다. */
    const makeChoiceHandler = (input: HTMLElement, doc: DocumentState) =>
      (selected: Detection[], choice: Choice) => {
        let draft = doc.draft;
        if (!draft) {
          // 사용자가 고친 뒤 분석을 기다리는 중이라면 지금 텍스트를 다시 분석해 기준을 맞춘다.
          if (readEditorText(input) !== doc.text) analyzeSync(input, doc);
          draft = {
            baseText: doc.text,
            detections: [...doc.detections],
            decisions: new Map<string, Choice>(),
            renderedText: doc.text,
            edits: [],
          };
          doc.draft = draft;
        }
        const current = draft;
        const previousDecisions = new Map(current.decisions);
        const previousEdits = current.edits;
        const previousRendered = current.renderedText;

        const targets = selected.length ? selected : current.detections;
        for (const d of targets) current.decisions.set(decisionKey(d), choice);
        const plan = renderPlan(current.baseText, current.detections, current.decisions, doc.replacements);
        current.edits = plan.edits;
        const token = ++doc.writeToken; // 이전에 예약된 쓰기는 더 이상 화면에 반영하지 않는다

        const rollback = () => {
          current.decisions = previousDecisions;
          current.edits = previousEdits;
          current.renderedText = previousRendered;
        };
        const fail = () => {
          if (doc.draft === current) rollback();
          showNotice('입력창을 바꾸지 못했어요. 직접 수정한 뒤 다시 보내 주세요.');
          analyzeSync(input, doc); // 실패한 상태가 배지에 남지 않게 다시 읽는다
        };

        if (plan.text === current.renderedText) {
          refreshUI(input, doc);
          return;
        }
        current.renderedText = plan.text;
        const commit = () => {
          doc.pendingWrites += 1;
          return writeEditorText(input, plan.text).finally(() => { doc.pendingWrites -= 1; });
        };
        void transitionEditorText(
          input, previousRendered, diffEdits(previousRendered, plan.text), commit,
        ).then((ok) => {
          if (token !== doc.writeToken) return; // 그 뒤에 고른 선택이 이 결과를 대신했다
          if (!ok) fail();
          else {
            // AI 답변에서 원래 단어로 되돌릴 수 있게 입력창에 넣은 치환을 기록 (메모리에만)
            recordPlan(doc.replacements, current.baseText, plan.edits);
            // 글이 바뀌면 문장도 새것이라 모델(L2) 검사도 다시 받는다. (안 하면 남은 이름·학교가 0개로 보였다)
            void analyze(input, doc);
          }
        }).catch(() => { if (token === doc.writeToken) fail(); });
      };

    const attach = (input: HTMLElement) => {
      if (states.has(input)) return;
      input.dataset.pgAttached = '1';
      const doc = new DocumentState(settings, exceptions);
      doc.onChange = (changed) => refreshUI(changed, doc);
      states.set(input, doc);
      watchInput(input, doc);
    };

    // 입력 요소는 사이트가 언제든 새로 만들므로 화면 전체를 주기적으로 다시 훑는다.
    const scan = () => {
      for (const input of collectTextEntries()) attach(input);
      for (const [input] of states) {
        if (!input.isConnected) {
          states.delete(input);
          removeBadge(input);
        }
      }
      reportCount();
    };

    scan();

    let scanTimer: number | undefined;
    new MutationObserver(() => {
      clearTimeout(scanTimer);
      scanTimer = window.setTimeout(scan, 150);
    }).observe(document.body, { childList: true, subtree: true });

    // 숨겨져 있다가 로그인 모달 등으로 나타난 입력 요소는 포커스 순간에 붙인다.
    document.addEventListener('focusin', (e) => {
      const input = nearestTextEntry(e.target);
      if (!input) return;
      attach(input);
      const doc = states.get(input);
      if (!doc) return;
      refreshUI(input, doc);
    }, true);

    document.addEventListener('focusout', () => {
      setTimeout(() => {
        if (!nearestTextEntry(document.activeElement)) clearHighlights();
      }, 0);
    }, true);

    installSendHook(
      (input) => states.get(input) ?? null,
      () => [...states.keys()],
      () => settings,
    );

    // AI 답변 속 [이름1] 같은 치환어를 내 화면에서만 원래 단어로 보여 준다.
    // 입력창마다 치환 맵이 따로라, 같은 치환어가 서로 다른 단어를 가리키면 그 치환어는 되돌리지 않는다.
    startRestore(() => {
      const table = new Map<string, string>();
      const conflict = new Set<string>();
      for (const doc of states.values()) {
        for (const [rep, orig] of doc.replacements.restorable()) {
          const prev = table.get(rep);
          if (prev !== undefined && prev !== orig) conflict.add(rep);
          else table.set(rep, orig);
        }
      }
      conflict.forEach((rep) => table.delete(rep));
      return table;
    });
  },
});
