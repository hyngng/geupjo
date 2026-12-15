# NER 라벨 일반화와 입력창 경계 오버레이

- 일반화 결과에 모델의 실제 NER 유형명(NAME, ADDRESS, SCHOOL, COMPANY, BIRTH)을 사용한다.
- 상태 뱃지는 탐지 문자 위치 대신 입력창이 화면에 보이는 경계의 아래쪽을 기준으로 배치한다.
- 텍스트 전환 복사본과 탐지 강조가 동일한 입력창·스크롤 조상·뷰포트 가시 경계를 공유한다. 복사본 레이아웃을 입력창의 border-box 크기와 내부 스크롤 위치에 맞추고 경계 밖은 렌더하지 않는다.
- 변경 파일: `extension/src/engine/transform.ts`, `extension/src/adapters/visibleBounds.ts`, `extension/entrypoints/content/highlight.ts`, `extension/entrypoints/content/ui.ts`, `extension/tests/engine/render-plan.test.ts`, `extension/tests/adapters/visibleBounds.test.ts`, `docs/03-client-architecture.md`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`, `docs/07-animation.md`.
- 검증: `pnpm compile`, `pnpm test`, `pnpm build`, `git diff --check`.
