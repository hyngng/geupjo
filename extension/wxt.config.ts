import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  manifest: {
    name: '개인정보 지킴이',
    description: '입력 중 개인정보를 감지하고 마스킹, 일반화를 제안합니다. 입력 내용은 기기 밖으로 나가지 않습니다.',
    permissions: ['storage', 'offscreen'],
    host_permissions: ['*://*/*'],
    // 단축키. 사용자는 chrome://extensions/shortcuts 에서 키를 바꿀 수 있다.
    // suggested_key 는 처음 설치할 때만 적용되고, 다른 확장과 겹치면 비어 있을 수 있다.
    commands: {
      // Chrome 단축키 화면은 command ID 순으로 정렬하므로 접두 번호로 표시 순서를 고정한다.
      '01-restore-all': {
        description: '한 번에 처리한 개인정보를 원문으로 되돌리기',
      },
      '02-mask-all': {
        suggested_key: { default: 'Alt+Q' },
        description: '입력창의 개인정보를 한 번에 마스킹',
      },
      '03-generalize-all': {
        description: '입력창의 개인정보를 한 번에 일반화',
      },
    },
    content_security_policy: {
      // WebAssembly 기반 로컬 모델 실행에 필요한 허용
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
