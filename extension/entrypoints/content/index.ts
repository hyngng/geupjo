// 설계 문서 4장 흐름 A(입력 중 선검사) + B(전송 경로)를 연결하는 진입점

import { browser } from 'wxt/browser';
import { SUPPORTED_SITES } from '../../src/shared/sites';
import { findAdapter } from '../../src/adapters';
import { getExceptions, getSettings } from '../../src/shared/storage';
import type { Message } from '../../src/shared/messages';
import type { Settings } from '../../src/shared/types';
import { DocumentState } from './state';
import { analyze, watchInput } from './watcher';
import { installSendHook } from './sendHook';
import { renderHighlights } from './highlight';
import { updateBadge } from './ui';
import { sendToBackground } from './runtime';
import { startRestore } from './restore';

export default defineContentScript({
  matches: SUPPORTED_SITES,
  runAt: 'document_idle',

  async main() {
    const adapter = findAdapter();
    if (!adapter) return;

    let settings: Settings = await getSettings();
    const exceptions = await getExceptions();
    const doc = new DocumentState(settings, exceptions);

    browser.runtime.onMessage.addListener((msg: Message) => {
      if (msg.target === 'content' && msg.kind === 'SETTINGS_CHANGED') {
        settings = msg.settings;
        doc.settings = settings;
      }
    });

    // 설정 화면(팝업)에서 바꾸면 바로 반영: 캐시를 비우고 지금 입력을 다시 검사
    browser.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || (!changes.settings && !changes.exceptions)) return;
      void (async () => {
        settings = await getSettings();
        doc.settings = settings;
        doc.exceptions = await getExceptions();
        doc.cache.clear();
        doc.l2Done.clear();
        const input = adapter.findInput();
        if (input) await analyze(input, adapter, doc);
      })();
    });

    // 결과가 바뀔 때마다 밑줄·배지 갱신, 감지 건수 보고
    doc.onChange = (input) => {
      const shown = doc.visibleDetections();
      renderHighlights(input, shown, doc.text); // 위치는 doc.text(innerText) 기준
      updateBadge(input, shown.length);
      void sendToBackground({ target: 'background', kind: 'DETECTION_COUNT', count: shown.length });
    };

    // 사이트가 입력창을 다시 그리는 경우가 있어 주기적으로 붙어 있는지 확인
    const attach = () => {
      const input = adapter.findInput();
      if (input && !input.dataset.pgAttached) {
        input.dataset.pgAttached = '1';
        watchInput(input, adapter, doc);
      }
    };
    attach();
    new MutationObserver(attach).observe(document.body, { childList: true, subtree: true });

    installSendHook(adapter, doc, () => settings);
    // AI 답변 속 [이름1] 같은 치환어를 내 화면에서만 원래 단어로 보여 준다
    startRestore(doc);
  },
});
