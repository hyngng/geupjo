# 021. 민감 상태 색 그라데이션 전환

## 무엇을 바꿨나

감지 구간 표시를 텍스트 입력과 contenteditable 모두 shadow 사각형으로 통일했다. 탐지 키가 같은 표시 요소를 다시 사용하고 초록 그라데이션을 CSS transition으로 펼쳐, 애니메이션 중 상태가 바뀌어도 현재 진행 상태에서 반대로 이어지도록 했다.

## 바꾼 파일

- `extension/entrypoints/content/highlight.ts`
- `extension/entrypoints/content/index.ts`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit -p tsconfig.json` — 통과
- `node_modules/.bin/vitest.cmd run` — 6개 파일, 101개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 통과
- `git diff --check` — 통과

## 남은 일

- 실제 지원 사이트에서 색 전환 중 빠르게 상태를 반전하는 시각 검증은 하지 않았다.
