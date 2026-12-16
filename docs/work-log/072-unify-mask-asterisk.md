# 마스킹 표기를 `*`로 통일

## 바꾼 것

- `extension/src/engine/transform.ts`의 `maskName()`과 `maskAll()`이 남는 문자를 `x` 대신 `*`로 바꾼다. 이름 일반화처럼 마스킹과 같은 결과를 내는 경로도 함께 `*`를 쓴다.
- 회귀 테스트의 기대값을 `*` 표기에 맞춰 갱신했다.
- `docs/04-client-implementation.md`, `docs/06-model-handoff.md`, `docs/10-client-spec.md`의 마스킹·일반화 결과 설명을 현재 표기에 맞췄다.

## 왜

마스킹 종류마다 `x`와 `*`가 섞여 결과 문자열이 달라 보였다. 마스킹 및 마스킹으로 대체되는 일반화 결과를 모두 `*`로 통일한다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`
