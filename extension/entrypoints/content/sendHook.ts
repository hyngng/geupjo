// 설계 문서 5-2 전송 가로채기
// - window capture 단계에서 사이트 로직보다 먼저 받는다
// - 캐시 조회 → 탐지 0건이면 통과, 있으면 확인 팝업
// - fail-open: 오류가 나면 전송을 막지 않는다

import type { SiteAdapter } from '../../src/adapters/types';
import type { Settings } from '../../src/shared/types';
import { applyChoices, previewChoices, type Choice } from '../../src/engine/transform';
import { judge } from '../../src/engine';
import type { DocumentState } from './state';
import { analyze } from './watcher';
import { showConfirm, showNotice } from './ui';
import { sendToBackground } from './runtime';

const L2_TIMEOUT_MS = 400; // 설계 문서 9장 타임아웃 정책

export function installSendHook(adapter: SiteAdapter, doc: DocumentState, getSettings: () => Settings) {
  let resuming = false;

  const handler = async (e: Event) => {
    if (resuming) return;
    const settings = getSettings();
    if (!settings.enabled || settings.domainAllowlist.includes(location.hostname)) return;

    const input = adapter.findInput();
    if (!input) return;

    if (e instanceof KeyboardEvent) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (!input.contains(e.target as Node)) return;
    } else {
      const btn = adapter.findSendButton();
      if (!btn || !btn.contains(e.target as Node)) return;
    }

    e.preventDefault();
    e.stopImmediatePropagation();

    try {
      // 캐시에 없는 변경분만 검사. L2는 타임아웃까지만 기다린다 (strict 모드면 끝까지)
      const work = analyze(input, adapter, doc, true);
      if (settings.strictMode) await work;
      else await Promise.race([work, new Promise((r) => setTimeout(r, L2_TIMEOUT_MS))]);

      const targets = doc.detections.filter((d) => judge(d, settings.alertLevel, doc.isBlocklisted()) === 'popup');
      if (targets.length > 0) {
        const choices = await showConfirm(targets, {
          l2Incomplete: doc.pendingL2,
          defaultAction: settings.defaultAction,
          // 확인 창에서 항목별로 "원래 단어 → 바뀔 모습"을 보여 준다 (실제 번호는 소모하지 않음)
          preview: (cs: Choice[]) => previewChoices(targets.map((d, i) => ({ detection: d, choice: cs[i] ?? 'mask' })), doc.replacements),
        });
        if (!choices) return; // 취소: 전송하지 않음

        const next = applyChoices(doc.text, choices, doc.replacements);
        if (next !== doc.text) {
          const ok = await adapter.writeText(input, next);
          if (!ok) {
            // 바꾼 글자가 입력창에 제대로 안 들어감 → 원문이 나갈 수 있으므로 전송하지 않는다
            showNotice('입력창을 바꾸지 못했어요. 직접 수정한 뒤 다시 보내 주세요.');
            return;
          }
          // 치환 후 재검사 (PRD 7.2): 남은 개인정보가 있으면 다시 확인받는다
          await analyze(input, adapter, doc);
          const left = doc.detections.filter((d) => judge(d, settings.alertLevel, doc.isBlocklisted()) === 'popup')
            .filter((d) => !choices.some((c) => c.choice === 'keep' && c.detection.text === d.text));
          if (left.length > 0) {
            showNotice(`아직 개인정보 ${left.length}개가 남아 있어요. 확인 후 다시 보내 주세요.`);
            return;
          }
        }

        for (const c of choices) {
          if (c.choice === 'keep') continue;
          void sendToBackground({
            target: 'background', kind: 'LOG_PROTECTION',
            domain: location.hostname, type: c.detection.type, action: c.choice,
          });
        }
      }
    } catch {
      // fail-open: 탐지 실패가 전송을 막으면 안 된다
      // TODO: 확장 아이콘에 "보호 일시 중지" 표시
    }

    resuming = true;
    try { adapter.resumeSend(); } finally { setTimeout(() => { resuming = false; }, 0); }
  };

  window.addEventListener('keydown', handler, true);
  window.addEventListener('click', handler, true);
}
