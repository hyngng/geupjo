import { createRequire } from 'node:module';
import path from 'node:path';
import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { SUPPORTED_SITES } from './src/shared/sites';

const require = createRequire(import.meta.url);

/**
 * L2 모델 실행 파일(ONNX Runtime WASM). transformers.js 는 기본으로 CDN 에서 받아오므로
 * 확장 안(ort/)에 넣고 offscreen 에서 그 경로를 쓰게 한다. (MV3 는 원격 코드 실행 금지, 온디바이스 원칙)
 * transformers.js 가 쓰는 onnxruntime-web 버전과 같아야 해서 저장소에 올리지 않고 빌드 때 복사한다.
 */
function onnxRuntimeFiles() {
  const transformersDir = path.dirname(require.resolve('@huggingface/transformers'));
  return ['ort-wasm-simd-threaded.asyncify.mjs', 'ort-wasm-simd-threaded.asyncify.wasm'].map((name) => ({
    absoluteSrc: require.resolve(`onnxruntime-web/${name}`, { paths: [transformersDir] }),
    relativeDest: `ort/${name}`,
  }));
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [tailwindcss()] }),
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      files.push(...onnxRuntimeFiles());
    },
  },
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
