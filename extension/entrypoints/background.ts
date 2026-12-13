import { COMMAND_CHOICES, type Message } from '../src/shared/messages';
import { addEntries, dayKey, pruneStats, sanitizeEntries } from '../src/shared/stats';
import { getSettings, getStats, saveStats } from '../src/shared/storage';
import { SUPPORTED_SITES } from '../src/shared/sites';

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

  // ── 보호 통계 기록 ──────────────────────────────────────────────
  // 여러 탭에서 동시에 와도 하나씩 순서대로 읽고-더하고-쓰도록 줄을 세운다.
  const supportedHosts = new Set(SUPPORTED_SITES.map((pattern) => new URL(pattern.replace('/*', '/')).hostname));
  let statsQueue: Promise<void> = Promise.resolve();
  const recordStats = (site: string, raw: unknown) => {
    const entries = sanitizeEntries(raw);
    if (!entries.length) return;
    statsQueue = statsQueue.then(async () => {
      if (!(await getSettings()).statsEnabled) return; // 옵트인 확인은 저장하는 쪽에서 한 번 더
      const today = dayKey();
      await saveStats(pruneStats(addEntries(await getStats(), today, site, entries), today));
    }).catch(() => {});
  };

  browser.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
    if (message.target !== 'background' || sender.id !== browser.runtime.id) return;
    if (message.kind === 'STATS_RECORD') {
      // 사이트 이름은 메시지를 믿지 않고 보낸 탭 주소에서 읽는다. 지원 사이트만 기록한다.
      let host = '';
      try { host = new URL(sender.tab?.url ?? sender.url ?? '').hostname; } catch { /* 주소 없음 */ }
      if (supportedHosts.has(host)) recordStats(host, message.entries);
      return;
    }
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
