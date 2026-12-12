import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { SUPPORTED_SITES } from './src/shared/sites';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: '개인정보 지킴이',
    description: '입력 중 개인정보를 감지하고 마스킹·일반화를 제안합니다. 입력 내용은 기기 밖으로 나가지 않습니다.',
    permissions: ['storage', 'offscreen'],
    host_permissions: SUPPORTED_SITES,
    // 단축키. 사용자는 chrome://extensions/shortcuts 에서 키를 바꿀 수 있다.
    // suggested_key 는 처음 설치할 때만 적용되고, 다른 확장과 겹치면 비어 있을 수 있다.
    commands: {
      'mask-all': {
        suggested_key: { default: 'Alt+Q' },
        description: '입력창의 개인정보를 한 번에 마스킹',
      },
      'generalize-all': {
        description: '입력창의 개인정보를 한 번에 일반화',
      },
      'restore-all': {
        description: '한 번에 처리한 개인정보를 원문으로 되돌리기',
      },
    },
    content_security_policy: {
      // WebAssembly(ONNX, OCR) 실행에 필요한 최소 허용
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
