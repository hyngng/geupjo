import { COMMAND_CHOICES, type Message } from '../src/shared/messages';

export default defineBackground(() => {
  let openingOffscreen: Promise<void> | null = null;

  const ensureOffscreen = async () => {
    if (await browser.offscreen.hasDocument()) return;
    if (!openingOffscreen) {
      openingOffscreen = browser.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['WORKERS'],
        justification: '확장에 포함된 ONNX 개인정보 탐지 모델을 브라우저 안에서 실행합니다.',
      }).finally(() => { openingOffscreen = null; });
    }
    await openingOffscreen;
  };

  browser.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    if (message.target !== 'background' || sender.id !== browser.runtime.id) return;
    if (message.kind !== 'NER_REQUEST' && message.kind !== 'NER_WARMUP') return;

    void (async () => {
      await ensureOffscreen();
      const forwarded = { ...message, target: 'offscreen' } as Message;
      return browser.runtime.sendMessage(forwarded);
    })().then(sendResponse).catch(() => sendResponse(null));
    return true;
  });

  // 단축키: 지금 보고 있는 탭의 content script 에 '전체 처리'를 부탁한다.
  // 지원하지 않는 사이트(content script 없음)에서는 조용히 무시한다.
  browser.commands.onCommand.addListener((command, tab) => {
    const choice = COMMAND_CHOICES[command];
    if (!choice) return;
    void (async () => {
      const target = tab?.id !== undefined
        ? tab
        : (await browser.tabs.query({ active: true, currentWindow: true }))[0];
      if (target?.id === undefined) return;
      await browser.tabs.sendMessage(target.id, { target: 'content', kind: 'APPLY_ALL', choice } satisfies Message);
    })().catch(() => {});
  });
});
