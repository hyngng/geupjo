// v1 지원 사이트. wxt.config.ts(권한)와 content script(matches)가 함께 사용한다.
// TODO(팀): 지원 사이트 3곳 확정 후 수정하고, src/adapters 에 어댑터를 추가할 것
export const SUPPORTED_SITES = [
  'https://chatgpt.com/*',
  'https://gemini.google.com/*',
  'https://wrtn.ai/*',
];
