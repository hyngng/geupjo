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
    content_security_policy: {
      // WebAssembly(ONNX, OCR) 실행에 필요한 최소 허용
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
