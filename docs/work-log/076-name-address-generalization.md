# 이름·주소 일반화 문구 변경

## 바꾼 것

- `extension/src/engine/transform.ts`의 `generalize()`에서 이름은 `누군가`, 주소는 `어딘가`를 반환하도록 바꿨다. 마스킹은 기존처럼 이름 첫 글자 유지·나머지 `*`, 주소 전체 `*`를 유지한다.
- `extension/tests/engine/render-plan.test.ts`, `extension/tests/engine/l1.test.ts`, `extension/tests/content/badge-count.test.ts`, `extension/tests/content/sweep.test.ts`의 기대 결과를 새 일반화 문구에 맞췄다.
- `README.md`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`, `docs/10-client-spec.md`의 일반화 예시를 갱신했다.

## 왜

이름 일반화가 마스킹과 같은 결과를 내고, 주소 일반화 문구가 유형명 `주소`로 남아 있었다. 일반화 결과를 각각 `누군가`, `어딘가`로 바꿔 마스킹과 구분되는 문맥 치환으로 만든다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`
