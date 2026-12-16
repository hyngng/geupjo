# 변환 완료 상태와 불필요한 치환 맵 정리

이메일 치환 계획을 회귀 테스트로 고정하고, 처리 배지와 강조가 선택 의도만으로 완료 표시되지 않게 했다. writer가 목표 텍스트를 확인한 후에만 탐지별 편집을 완료 상태로 반영한다. 현재 모든 개인정보 유형이 명시 치환 규칙을 가지므로 사용되지 않던 번호 토큰 맵과 인자를 제거하고, 변환 스위치에 exhaustiveness 검사를 둔다. 주소 일반화 결과를 `주소`로 통일하고 설계 원칙을 `AGENTS.md`에 추가했다.

변경 파일: `AGENTS.md`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`, `extension/src/engine/transform.ts`, `extension/src/engine/automatic.ts`, `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/state.ts`, `extension/entrypoints/content/ui.ts`, `extension/entrypoints/content/sendHook.ts`, `extension/tests/engine/l1.test.ts`, `extension/tests/engine/l1-more.test.ts`, `extension/tests/engine/render-plan.test.ts`, `extension/tests/content/badge-count.test.ts`.

검증: 로컬 Vitest 18개 파일·178개 테스트 통과, `tsc --noEmit` 통과, `git diff --check` 통과. `corepack pnpm test`는 Corepack의 패키지 레지스트리 접근 실패로 시작되지 않아 설치된 로컬 Vitest 바이너리로 같은 테스트를 실행했다.
