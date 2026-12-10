// 확장을 새로고침(업데이트)하면, 이미 열려 있던 탭의 예전 content script 는 확장과 연결이 끊긴다.
// 그 상태에서 browser.runtime 을 부르면 "Extension context invalidated" 가 동기적으로 던져져
// .catch() 로도 잡히지 않고 확장 오류 목록에 쌓인다. 여기서 한 번에 막는다.

import { browser } from 'wxt/browser';
import type { Message } from '../../src/shared/messages';

/** 확장과 아직 연결되어 있는지. 끊기면 runtime.id 가 사라진다 */
export function extensionAlive(): boolean {
  try {
    return Boolean(browser.runtime?.id);
  } catch {
    return false;
  }
}

/** 연결이 끊겼으면 보내지 않고 undefined. 오류는 삼킨다 (fail-open) */
export async function sendToBackground<T = unknown>(msg: Message): Promise<T | undefined> {
  if (!extensionAlive()) return undefined;
  try {
    return (await browser.runtime.sendMessage(msg)) as T;
  } catch {
    return undefined;
  }
}
