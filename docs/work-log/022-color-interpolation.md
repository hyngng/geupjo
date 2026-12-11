# 022. 색상 자체의 곡선 보간으로 전환 수정

## 무엇을 바꿨나

상태 변경 시 색 오버레이가 펼쳐지던 효과를 제거했다. 빨강과 초록 배경색 자체를 같은 사각형에서 cubic-bezier 곡선으로 보간하며, 전환 중 반전은 현재 색상에서 새 목표로 이어진다.

## 바꾼 파일

- `extension/entrypoints/content/highlight.ts`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit -p tsconfig.json` — 통과
- `node_modules/.bin/vitest.cmd run` — 6개 파일, 101개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 통과
- `git diff --check` — 통과

## 남은 일

- 실제 지원 사이트에서 상태 색을 전환 중 반전하는 시각 검증은 하지 않았다.
