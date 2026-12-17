# 생년월일 일반화 문구 변경

## 바꾼 것

- `extension/src/engine/transform.ts`의 `generalize()`에서 생년월일은 숫자를 `*`로 바꾸는 대신 `언젠가`를 반환하도록 바꿨다. 마스킹은 기존처럼 숫자만 `*`로 바꾸고 날짜 구분자와 단위를 유지한다.
- `extension/tests/engine/render-plan.test.ts`의 일반화 기대 결과와 전환 쓰기 편집 개수를 새 문구에 맞췄다.
- `README.md`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`, `docs/10-client-spec.md`의 일반화 예시를 갱신했다.

## 왜

이름·주소처럼 생년월일도 마스킹과 구분되는 일반화 결과를 쓰기 위해 `언젠가`로 바꾼다. 생년월일 마스킹은 종전의 숫자 `*` 처리를 유지한다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`
