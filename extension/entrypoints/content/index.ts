// 설계 문서 4장 흐름 A(입력 중 선검사) + B(전송 경로)를 연결하는 진입점

import { browser } from 'wxt/browser';
import { SUPPORTED_SITES } from '../../src/shared/sites';
import { findAdapter } from '../../src/adapters';
import { collectTextEntries, nearestTextEntry } from '../../src/adapters/editor';
import { getExceptions, getSettings } from '../../src/shared/storage';
import type { DetectionCountResponse, Message } from '../../src/shared/messages';
import type { Settings } from '../../src/shared/types';
import { DocumentState } from './state';
import { analyze, watchInput } from './watcher';
import { installSendHook } from './sendHook';
import { clearHighlights, renderHighlights } from './highlight';
import { removeBadge, updateBadge } from './ui';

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
      browser.runtime.sendMessage({ target: 'background', kind: 'DETECTION_COUNT', count } satisfies Message).catch(() => {});
    };

    // 설정 화면·팝업에서 바꾼 값을 새로고침 없이 반영한다. (새 권한 없음)
    browser.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local' || !changes.settings) return;
      void getSettings()
        .then((next) => {
          settings = next;
          for (const [input, doc] of states) {
            doc.settings = next;
            doc.cache.clear(); // 종류·강도가 바뀌면 문장별 캐시를 다시 만든다
            if (!next.enabled) {
              doc.detections = [];
              updateBadge(input, 0);
            }
          }
          if (!next.enabled) clearHighlights();
          else for (const [input, doc] of states) void analyze(input, doc);
          reportCount();
        })
        .catch(() => {});
    });

    const attach = (input: HTMLElement) => {
      if (states.has(input)) return;
      input.dataset.pgAttached = '1';
      const doc = new DocumentState(settings, exceptions);
      // 결과가 바뀔 때마다 밑줄·배지 갱신, 감지 건수 보고
      doc.onChange = (changed) => {
        const shown = doc.visibleDetections();
        renderHighlights(changed, shown);
        updateBadge(changed, shown.length);
        reportCount();
      };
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
      const shown = doc.visibleDetections();
      renderHighlights(input, shown);
      updateBadge(input, shown.length);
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
  },
});
