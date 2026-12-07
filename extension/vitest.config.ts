import { defineConfig } from 'vitest/config';

// 탐지 엔진(src/engine)은 브라우저 API 없이 Node 에서 테스트한다
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] },
});
