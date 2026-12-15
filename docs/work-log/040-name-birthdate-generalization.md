# 이름·생년월일 일반화 결과 변경

일반화에서 이름은 공백을 보존하면서 첫 글자만 남기고 나머지를 `x`로 바꾸며, 생년월일은 숫자를 `*`로 바꾸고 날짜 구분자와 단위를 유지한다. 이 유형들은 결과가 마스킹과 같더라도 일반화 선택지를 계속 제공한다. 회귀 테스트와 구현 문서를 갱신했다.

변경 파일: `extension/src/engine/transform.ts`, `extension/entrypoints/content/ui.ts`, `extension/tests/engine/render-plan.test.ts`, `extension/tests/engine/l1.test.ts`, `extension/tests/engine/automatic.test.ts`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`.

검증: 로컬 Vitest로 18개 파일의 176개 테스트가 통과했고, TypeScript 컴파일(`tsc --noEmit`)과 `git diff --check`가 통과했다.
