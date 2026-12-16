# 선택 전환 쓰기 계획과 애니메이션 diff 분리

## 변경

- 선택 전환의 실제 입력창 쓰기 범위를 기준 텍스트의 탐지 편집 계획으로부터 직접 계산한다.
- 문자 Myers diff는 애니메이션에만 사용한다. 공백을 공유하는 복원 값에서 생기는 0길이 삽입 편집과 diff 탐색 상한이 쓰기 계획을 깨뜨리지 않는다.
- 일반화에서 원문 복원, 여러 L2 구간 전환, stale source plan 거부를 가짜 값으로 회귀 검증한다.

## 파일

- `extension/src/engine/transform.ts`
- `extension/src/adapters/editor.ts`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/sendHook.ts`
- `extension/tests/engine/render-plan.test.ts`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `cd extension && pnpm test` — 15개 파일, 176개 테스트 통과
- `cd extension && pnpm compile` — 통과
- `cd extension && pnpm build` — 통과. 기존 대형 청크 경고가 출력됨
- `git diff --check` — 통과

## 남은 점

- 실제 웹 편집기의 undo·selection 동작은 브라우저에서 별도 수동 확인이 필요하다.
