import type { SiteAdapter, SiteSelectors } from './types';

// 2026-12-06 Step 2 조사 결과 (개발 가이드 문서의 조사표 참고)
// - 언어에 따라 바뀌는 aria-label, 디자인용 class 는 쓰지 않는다.
// - 세 사이트 모두 메시지를 보내면 입력칸을 새로 만든다 → 필요할 때마다 다시 찾는다.
export const SITE_SELECTORS: SiteSelectors[] = [
  {
    id: 'chatgpt',
    hosts: ['chatgpt.com'],
    input: 'div.ProseMirror[contenteditable="true"]',
    // 입력칸을 감싼 form 안의 submit 버튼
    sendButton: 'form:has(div.ProseMirror[contenteditable="true"]) button[type="submit"]',
  },
  {
    id: 'gemini',
    hosts: ['gemini.google.com'],
    input: 'div.ql-editor[contenteditable="true"]',
    // form 이 없어서 버튼 안의 화살표 아이콘으로 찾는다 (답변 생성 중에는 '중지' 버튼으로 바뀜)
    sendButton: 'button:has(mat-icon[fonticon="arrow_upward"])',
  },
  {
    id: 'claude',
    hosts: ['claude.ai'],
    input: 'div[data-testid="chat-input"][contenteditable="true"]',
    sendButton: 'button[data-testid="chat-input-send"]',
  },
];

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();

export function createAdapter(sel: SiteSelectors): SiteAdapter {
  return {
    id: sel.id,
    matches: (url) => sel.hosts.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`)),
    findInput: () => document.querySelector<HTMLElement>(sel.input),
    findSendButton: () => document.querySelector<HTMLElement>(sel.sendButton),

    readText(el) {
      return el.isContentEditable ? el.innerText : (el as HTMLTextAreaElement).value;
    },

    async writeText(el, text) {
      el.focus();
      if (el.isContentEditable) {
        // 세 사이트 모두 검증한 방식: 전체 선택 → 편집기가 선택을 알아차리도록 잠깐 대기 → 붙여넣기 이벤트
        // insertText 를 쓰면 ChatGPT 에서 `**` 가 마크다운(굵은 글씨)으로 바뀌는 문제가 있었다.
        document.execCommand('selectAll');
        await wait(50);
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      } else {
        // textarea 사이트 대비 (현재 3곳에는 없음): 네이티브 setter + input 이벤트
        const ta = el as HTMLTextAreaElement;
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
        setter?.call(ta, text);
        ta.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      }
      await wait(30); // 편집기가 화면을 다시 그릴 시간
      return normalize(this.readText(el)) === normalize(text);
    },

    resumeSend() {
      this.findSendButton()?.click();
    },
  };
}

export function findAdapter(url = new URL(location.href)): SiteAdapter | null {
  const sel = SITE_SELECTORS.find((s) => createAdapter(s).matches(url));
  return sel ? createAdapter(sel) : null;
}
