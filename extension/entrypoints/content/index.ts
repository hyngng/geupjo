// 설계 문서 4장 흐름 A(입력 중 선검사) + B(전송 경로)를 연결하는 진입점

import { browser } from 'wxt/browser';
import { findAdapter } from '../../src/adapters';
import { collectOpenShadowRoots, collectTextEntries, deepActiveElement, isVisible, nearestTextEntry, readEditorText, writeEditorText } from '../../src/adapters/editor';
import { writeFailureMessage } from '../../src/adapters/editor-write';
import { isDomainAllowlisted } from '../../src/shared/domain';
import { getExceptions, getSettings } from '../../src/shared/storage';
import type { Message } from '../../src/shared/messages';
import type { Detection, Settings } from '../../src/shared/types';
import { choiceForDraft, DocumentState } from './state';
import { analyze, analyzeSync, watchInput } from './watcher';
import { installSendHook } from './sendHook';
import { installFileWatcher } from './fileWatcher';
import { onFileScanResult } from '../../src/files/events';
import { clearHighlight, clearHighlights, renderHighlights, setHighlightTheme } from './highlight';
import { removeBadge, setContentTheme, showNotice, transitionEditorText, updateBadge, type BadgeView } from './ui';
import { decisionKey, diffEdits, mapRange, planTransitionEdits, renderPlan, supportsGeneralization, type Choice, type InlineTransition } from '../../src/engine/transform';

export default defineContentScript({
  matches: ['*://*/*'],
  // iframe 안에 임베드된 입력 폼도 같은 규칙으로 감시한다.
  allFrames: true,
  runAt: 'document_idle',

  async main() {
    if (!findAdapter()) return;

    let settings: Settings = await getSettings();
    const syncTheme = () => {
      const dark = settings.theme === 'dark' || (settings.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      setContentTheme(settings.theme);
      setHighlightTheme(dark ? 'dark' : 'light');
    };
    syncTheme();
    const onSystemTheme = () => { if (settings.theme === 'system') syncTheme(); };
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onSystemTheme);
    let phraseAllowlist = await getExceptions();
    // 화면에 있는 입력 요소마다 상태를 따로 둔다 (글자·탐지 결과·치환 맵이 서로 섞이지 않게)
    const states = new Map<HTMLElement, DocumentState>();

    browser.runtime.onMessage.addListener((msg: Message) => {
      if (msg.target === 'content' && msg.kind === 'APPLY_ALL') {
        applyAll(msg.choice);
      }
    });

    // 설정 화면·팝업에서 바꾼 값을 새로고침 없이 반영한다. (새 권한 없음)
    browser.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;
      if (changes.exceptions) {
        void getExceptions()
          .then((next) => {
            phraseAllowlist = next;
            for (const [input, doc] of states) {
              doc.exceptions = next;
              doc.cache.clear(); // 목록이 바뀌면 문장별 결과를 다시 만든다
              doc.draft = null;
              if (doc.settings.enabled) void analyze(input, doc);
              refreshUI(input, doc);
            }
          })
          .catch(() => {});
      }
      if (!changes.settings) return;
      const oldSettings = changes.settings.oldValue as Partial<Settings> | undefined;
      const newSettings = changes.settings.newValue as Partial<Settings> | undefined;
      const detectionKeys: (keyof Settings)[] = ['enabled', 'enabledTypes', 'alertLevel', 'domainAllowlist'];
      const detectionChanged = detectionKeys.some((key) =>
        JSON.stringify(oldSettings?.[key]) !== JSON.stringify(newSettings?.[key]),
      );
      void getSettings()
        .then((next) => {
          settings = next;
          syncTheme();
          for (const [input, doc] of states) {
            doc.settings = next;
            if (detectionChanged) {
              doc.cache.clear(); // 탐지 결과에 영향을 주는 설정만 캐시와 선택을 다시 만든다
              doc.draft = null;
            }
          }
          if (detectionChanged && !next.enabled) {
            for (const doc of states.values()) doc.detections = [];
            clearHighlights();
          } else if (detectionChanged) {
            for (const [input, doc] of states) void analyze(input, doc);
          }
          for (const [input, doc] of states) refreshUI(input, doc);
        })
        .catch(() => {});
    });

    /** 배지에 보여 줄 상태. 선택 중에는 기준 텍스트의 항목을, 그 외에는 현재 텍스트의 항목을 쓴다. */
    const viewFor = (doc: DocumentState): BadgeView => {
      const draft = doc.draft;
      const items = doc.visibleDetections(draft?.detections);
      const busy = doc.isBusy();
      if (draft) {
        return {
          items,
          count: doc.remainingCount(),
          busy,
          hasChanges: true,
          choice: choiceForDraft(items, draft.decisions, draft.batchChoice),
          getChoice: (detection) => draft.decisions.get(decisionKey(detection)) ?? draft.batchChoice ?? 'keep',
          toRendered: (start: number, end: number) => mapRange(start, end, draft.edits),
        };
      }
      return { items, count: items.length, busy, hasChanges: false, choice: 'keep' };
    };

    const refreshUI = (input: HTMLElement, doc: DocumentState, previewEdits?: InlineTransition[]) => {
      const view = viewFor(doc);
      const draft = doc.draft;
      if (draft) {
        renderHighlights(input, doc.visibleDetections(draft.detections).map((d) => {
          const range = mapRange(d.start, d.end, previewEdits ?? draft.edits);
          const choice = draft.decisions.get(decisionKey(d));
          return {
            key: decisionKey(d), detection: { ...d, ...range },
            processed: draft.verifiedText === draft.renderedText &&
              (choice === 'mask' || choice === 'generalize') &&
              draft.verifiedEdits.some((edit) => edit.start === d.start && edit.end === d.end),
          };
        }));
      } else {
        const highlighted = doc.visibleDetections().map((d) => ({ key: decisionKey(d), detection: d, processed: false }));
        renderHighlights(input, highlighted);
      }
      updateBadge(input, view.items, makeChoiceHandler(input, doc), view);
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
            batchChoice: null,
            renderedText: doc.text,
            edits: [],
            verifiedText: doc.text,
            verifiedEdits: [],
          };
          doc.draft = draft;
        }
        const current = draft;
        const previousDecisions = new Map(current.decisions);
        const previousBatchChoice = current.batchChoice;
        const previousEdits = current.edits;
        const previousRendered = current.renderedText;
        const previousVerifiedText = current.verifiedText;
        const previousVerifiedEdits = current.verifiedEdits;

        const targets = selected.length ? selected : current.detections;
        const effectiveChoice = (detection: Detection): Choice => choice === 'generalize' && !supportsGeneralization(detection)
          ? 'mask' : choice;
        for (const d of targets) current.decisions.set(decisionKey(d), effectiveChoice(d));
        const plan = renderPlan(current.baseText, current.detections, current.decisions);
        const writeEdits = planTransitionEdits(current.baseText, previousRendered, plan.text, previousEdits, plan.edits);
        if (plan.text !== previousRendered && writeEdits === null) {
          current.decisions = previousDecisions;
          showNotice(writeFailureMessage('invalid-plan'));
          analyzeSync(input, doc);
          return;
        }
        const targetKeys = new Set(targets.map(decisionKey));
        const visibleTargets = doc.visibleDetections(current.detections);
        const allVisibleTargetsSelected = visibleTargets.length > 0 &&
          visibleTargets.every((detection) => targetKeys.has(decisionKey(detection)));
        current.batchChoice = allVisibleTargetsSelected ? choice : null;
        current.edits = plan.edits;
        const token = ++doc.writeToken; // 이전에 예약된 쓰기는 더 이상 화면에 반영하지 않는다

        const rollback = () => {
          current.decisions = previousDecisions;
          current.batchChoice = previousBatchChoice;
          current.edits = previousEdits;
          current.renderedText = previousRendered;
          current.verifiedText = previousVerifiedText;
          current.verifiedEdits = previousVerifiedEdits;
        };
        let writeFailure: string | null = null;
        const fail = () => {
          if (doc.draft === current) rollback();
          showNotice(writeFailure ?? '입력창 변경에 실패했어요. 내용을 확인한 뒤 다시 시도해 주세요.');
          analyzeSync(input, doc); // 실패한 상태가 배지에 남지 않게 다시 읽는다
        };

        if (plan.text === current.renderedText) {
          refreshUI(input, doc);
          return;
        }
        current.renderedText = plan.text;
        // 선호 상태와 배경색은 입력창 쓰기 완료를 기다리지 않고 전환 첫 프레임에 반영한다.
        refreshUI(input, doc, previousEdits);
        const commit = () => {
          doc.pendingWrites += 1;
          const isCurrent = () => input.isConnected && doc.writeToken === token &&
            doc.draft === current && current.renderedText === plan.text;
          return writeEditorText(input, plan.text, isCurrent, writeEdits ?? [], previousRendered)
            .then((result) => {
              if (!result.ok) writeFailure = writeFailureMessage(result.reason);
              return result.ok;
            }).finally(() => { doc.pendingWrites -= 1; });
        };
        void transitionEditorText(
          input, previousRendered, diffEdits(previousRendered, plan.text), commit,
        ).then((ok) => {
          if (token !== doc.writeToken) return; // 그 뒤에 고른 선택이 이 결과를 대신했다
          if (!ok) fail();
          else {
            current.verifiedText = plan.text;
            current.verifiedEdits = plan.edits;
            analyzeSync(input, doc);
          }
        }).catch(() => { if (token === doc.writeToken) fail(); });
      };

    // ── 단축키: 입력창의 모든 항목을 한 번에 처리 ──────────────────────────
    // 배지의 '전체' 버튼과 같은 길(makeChoiceHandler)을 쓰므로 결과·애니메이션·되돌리기가 똑같다.
    let lastInput: HTMLElement | null = null; // 단축키를 누를 때 포커스가 잠깐 빠져 있어도 쓰도록 기억

    const pickInput = (): HTMLElement | null => {
      const focused = nearestTextEntry(deepActiveElement());
      if (focused && states.has(focused)) return focused;
      if (lastInput && lastInput.isConnected && states.has(lastInput)) return lastInput;
      return [...states.keys()].find((el) => el.isConnected && isVisible(el)) ?? null;
    };

    const DONE_LABEL: Record<Choice, string> = { mask: '마스킹했어요', generalize: '일반화했어요', keep: '원문으로 되돌렸어요' };

    const applyAll = (choice: Choice) => {
      if (!settings.enabled || isDomainAllowlisted(location.hostname, settings.domainAllowlist)) {
        showNotice('보호가 꺼져 있는 사이트라서 처리하지 않았어요.');
        return;
      }
      const input = pickInput();
      const doc = input ? states.get(input) : undefined;
      if (!input || !doc) return;

      // 마지막 분석 뒤에 글자가 바뀌었으면 지금 텍스트로 다시 맞춘다.
      if (readEditorText(input) !== (doc.draft?.renderedText ?? doc.text)) analyzeSync(input, doc);

      if (choice === 'keep' && !doc.draft) {
        showNotice('되돌릴 항목이 없어요.');
        return;
      }
      const items = viewFor(doc).items;
      if (items.length === 0) {
        showNotice('처리할 개인정보가 없어요.');
        return;
      }
      makeChoiceHandler(input, doc)(items, choice);
      showNotice(`개인정보 ${items.length}개를 ${DONE_LABEL[choice]}.`, 2500);
    };

    const attach = (input: HTMLElement) => {
      if (states.has(input)) return;
      input.dataset.pgAttached = '1';
      const doc = new DocumentState(settings, phraseAllowlist);
      doc.onChange = (changed) => refreshUI(changed, doc);
      states.set(input, doc);
      watchInput(input, doc);
    };

    // 입력 요소는 사이트가 언제든 새로 만들거나 속성을 바꾸므로 문서와 열린 shadow root를 다시 훑는다.
    const observedRoots = new WeakSet<Node>();
    let scanTimer: number | undefined;
    const observer = new MutationObserver(() => {
      clearTimeout(scanTimer);
      scanTimer = window.setTimeout(scan, 150);
    });
    const observeRoot = (root: Node) => {
      if (observedRoots.has(root)) return;
      observedRoots.add(root);
      observer.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['contenteditable', 'disabled', 'readonly', 'hidden'],
      });
    };
    const scan = () => {
      observeRoot(document.body);
      for (const root of collectOpenShadowRoots()) observeRoot(root);
      for (const input of collectTextEntries()) attach(input);
      for (const [input] of states) {
        if (!input.isConnected) {
          states.delete(input);
          removeBadge(input);
          clearHighlight(input);
        }
      }
    };

    scan();

    // 숨겨져 있다가 로그인 모달 등으로 나타난 입력 요소는 포커스 순간에 붙인다.
    document.addEventListener('focusin', (e) => {
      const input = nearestTextEntry(e.target, e.composedPath());
      if (!input) return;
      attach(input);
      lastInput = input;
      const doc = states.get(input);
      if (!doc) return;
      refreshUI(input, doc);
    }, true);

    document.addEventListener('focusout', () => {
      setTimeout(() => {
        if (!nearestTextEntry(deepActiveElement())) clearHighlights();
      }, 0);
    }, true);

    installSendHook(
      (input) => states.get(input) ?? null,
      () => [...states.keys()],
      () => settings,
    );

    // 파일 감지는 업로드를 막지 않는 사후 확인이다. 원문·파일명은 표시하지 않고 건수만 알린다.
    onFileScanResult((result) => {
      if (result.status === 'scanned') {
        const n = result.counts.visible;
        showNotice(n > 0
          ? `첨부한 파일에서 개인 정보 ${n}건을 찾았어요. 업로드 전에 확인해 주세요.`
          : '첨부한 파일에서 표시할 개인 정보가 발견되지 않았어요.', 6000);
      } else if (result.kind === 'pdf' && result.reason === 'empty') {
        showNotice('PDF에서 선택할 수 있는 텍스트를 찾지 못했어요. 스캔 이미지 OCR은 지원하지 않아요.', 5500);
      } else if (result.reason === 'too-large') {
        showNotice('PDF가 너무 커서 검사하지 않았어요. 최대 12MB까지 검사할 수 있어요.', 5000);
      } else if (result.status === 'error') {
        showNotice('파일을 읽거나 검사하지 못했어요. 파일은 그대로 첨부됩니다.', 5000);
      }
    });
    installFileWatcher({
      getSettings: () => settings,
      getExceptions,
    });
  },
});
