// 설계 문서 3장: background 는 content ↔ offscreen 중계
// - offscreen 문서는 처음 요청이 올 때 한 번만 만든다
// - service worker 는 언제든 꺼질 수 있어 모델은 여기서 들고 있지 않는다

import { browser } from 'wxt/browser';
import type { Message, NerResult } from '../src/shared/messages';

const OFFSCREEN_URL = 'offscreen.html';
let creating: Promise<void> | null = null;

async function ensureOffscreen(): Promise<void> {
  if (await browser.offscreen.hasDocument()) return;
  creating ??= browser.offscreen
    .createDocument({
      url: OFFSCREEN_URL,
      reasons: [browser.offscreen.Reason.WORKERS],
      justification: '입력 텍스트의 개인정보를 기기 안에서 AI 모델로 검사합니다 (WebAssembly).',
    })
    .finally(() => { creating = null; });
  await creating;
}

async function relay(msg: Message): Promise<unknown> {
  await ensureOffscreen();
  return browser.runtime.sendMessage({ ...msg, target: 'offscreen' } as Message);
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((msg: Message, _sender, sendResponse) => {
    if (msg.target !== 'background') return;

    if (msg.kind === 'NER_WARMUP') {
      relay(msg).then(sendResponse, () => sendResponse({ ok: false }));
      return true;
    }

    if (msg.kind === 'NER_REQUEST') {
      relay(msg).then(sendResponse, (e) =>
        sendResponse({
          reqId: msg.reqId, docId: msg.docId, version: msg.version, entities: [], error: String(e),
        } satisfies NerResult),
      );
      return true;
    }
  });
});
