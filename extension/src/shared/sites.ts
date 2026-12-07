// v1 지원 사이트. wxt.config.ts(권한)와 content script(matches)가 함께 사용한다.
// 2026-12-06 Step 2 조사로 확정: ChatGPT, Gemini, Claude (뤼튼 → Claude로 변경)
export const SUPPORTED_SITES = [
  'https://chatgpt.com/*',
  'https://gemini.google.com/*',
  'https://claude.ai/*',
];
