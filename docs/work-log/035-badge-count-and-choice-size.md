# 배지 남은 건수 기준과 인페이지 선택 크기 수정

## 변경

- 선택 처리 중 배지 건수를 draft가 소유한 탐지 목록과 결정 맵으로 계산해, 치환 후 재탐지 결과와 원본 좌표의 결정을 섞지 않도록 했다.
- 코너 상태 배지와 원문·마스킹·일반화 선택을 설정창 세그먼트와 같은 36px 버튼, 15px 글자 크기로 키웠다.
- 배지 카운트 계산의 가짜 탐지 회귀 테스트를 추가했다.

## 파일

- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/entrypoints/content/ui.ts`
- `extension/tests/content/badge-count.test.ts`
- `docs/07-animation.md`

## 검증

- `cd extension && pnpm test` — 16개 파일, 177개 테스트 통과
- `cd extension && pnpm compile` — 통과
- `cd extension && pnpm build` — 통과. 기존 대형 청크 경고가 출력됨
- `git diff --check` — 통과
