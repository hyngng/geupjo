# 032. 하이라이트 사각형 위치, 크기 전환 애니메이션 제거

## 무엇을 바꿨나

- `extension/entrypoints/content/highlight.ts`
  - `.mark`의 `transition`에서 `left`, `top`, `width`, `height`를 삭제하고 배경색과 밑줄색(`background-color`, `box-shadow`) 전환만 남겼다.

## 왜

- 위치와 크기에 280ms 전환이 걸려 있어 스크롤 시 강조 사각형이 텍스트를 뒤늦게 따라오는 문제가 있었다.

## 검증

- `extension/`에서 `corepack pnpm compile` 통과
- `extension/`에서 `corepack pnpm test` 통과 (15개 파일, 171개 테스트)
- `extension/`에서 `corepack pnpm wxt build` 통과
