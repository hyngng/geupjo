# 일괄 일반화의 메뉴 상태 표시 수정

## 변경

- 일괄 일반화에서 일반화 미지원 유형을 마스킹해도 선택 메뉴에는 사용자가 요청한 일반화가 선택 상태로 보이도록 했다.
- 일부 항목을 개별 변경하면 항목별 결정을 기준으로 선택 상태를 다시 계산한다.
- 가짜 탐지 항목으로 혼합 결정과 일괄 의도 표시를 회귀 검증한다.

## 파일

- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/tests/content/badge-count.test.ts`
- `docs/07-animation.md`

## 검증

- `cd extension && pnpm test` — 16개 파일, 178개 테스트 통과
- `cd extension && pnpm compile` — 통과
- `cd extension && pnpm build` — 통과. 기존 대형 청크 경고가 출력됨
- `git diff --check` — 통과
