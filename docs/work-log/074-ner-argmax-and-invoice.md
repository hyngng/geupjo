# NER argmax 판정 보존과 송장번호 마스킹 고정

## 바꾼 것

- `extension/src/engine/index.ts`의 `judge()`에서 `source: 'ner'` 탐지의 `0.5` 미만 `ignore` 하한을 없앴다. 모델이 argmax로 만든 NER 구간은 점수와 무관하게 모두 표시한다(`보통`에서 `0.8` 미만은 `review`, 그 외는 `protect`).
- `extension/src/engine/ner.ts`의 NER 타입과 라벨 매핑에 `INVOICE` → `invoice`를 추가해 모델이 송장 라벨을 내면 클라이언트가 디코딩할 수 있게 했다. 현재 번들 모델 라벨에는 `INVOICE`가 없어 송장번호 탐지는 기존 규칙 L2가 맡는다.
- `extension/src/engine/transform.ts`의 `generalize()`에서 송장번호의 `[송장번호]` 반환을 없애 `null`로 바꿨다. `supportsGeneralization()`이 거짓이 되어 개별 메뉴에서 일반화가 숨겨지고, 일괄 일반화·전송 기본 처리에서도 송장번호는 마스킹(`keepLast` 마지막 4자리 유지)으로 적용된다.
- `extension/tests/engine/ner.test.ts`, `extension/tests/engine/automatic.test.ts`, `extension/tests/engine/render-plan.test.ts`에 저점수 `SCHOOL` argmax 표시, 저점수 NER 전송 처리, `INVOICE` 디코딩, 송장번호 마스킹 고정 회귀 테스트를 추가·수정했다.
- `docs/04-client-implementation.md`, `docs/05-client-ner-integration.md`, `docs/09-architecture-diagrams.md`, `docs/10-client-spec.md`를 갱신했다.

## 왜

- 모델은 `예시학교`를 `SCHOOL`(0.437)로 감지하지만 클라이언트가 `0.5` 미만을 `ignore`로 버려 학교명이 표시되지 않았다. 문서와 모델 평가는 argmax 판정을 보존한다고 되어 있어 클라이언트도 같은 기준을 따르게 했다.
- 송장번호는 마스킹·일반화 선택에 따라 결과가 달라지지 않고 항상 마스킹되어야 한다.
- 현재 모델에는 `INVOICE` 라벨이 없어 ML 감지만으로 바꾸면 송장번호 탐지가 사라진다. 클라이언트 수용 경로만 준비하고 규칙 L2 탐지는 유지했다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`

## 남은 일

- 모델에 `INVOICE` 라벨을 학습·전달하면 규칙 L2 송장 탐지를 제거하고 NER 경로로 일원화한다.
- 모델이 학교명을 `COMPANY`로 분류하거나 `O`로 놓치는 문장은 이 클라이언트 수정으로 해결되지 않으므로 별도 모델·규칙 보강이 필요하다.
