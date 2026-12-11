# 019. 민감 구간별 전환 애니메이션과 처리 상태 강조

## 무엇을 바꿨나

여러 변경 사이의 평문까지 하나의 애니메이션으로 묶던 diff를 변경 구간별로 나눴다. 마스킹·일반화된 민감 구간은 초록색, 미처리 구간은 빨간색으로 표시하고 하단 2px 강조선을 유지한다.

## 바꾼 파일

- `extension/src/engine/transform.ts`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/highlight.ts`
- `extension/tests/engine/render-plan.test.ts`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `extension/node_modules/.bin/tsc.cmd --noEmit -p extension/tsconfig.json` — 통과
- `git diff --check` — 통과

## 남은 일

- 지원 사이트 입력창에서 다중 변경 애니메이션과 빨강·초록 강조를 시각 확인하지 않았다.
