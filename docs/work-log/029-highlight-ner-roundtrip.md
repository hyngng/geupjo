# 029. 입력창 강조 좌표·구조화 정보 탐지·되돌림 안정화

문단 편집기의 `innerText`에는 DOM 텍스트 노드에 없는 줄바꿈이 포함될 수 있다. 하이라이트가 별도 단순 누적 매핑을 써서 문단 이후의 감지 위치를 잘못 그리던 경로를 제거했다. 하이라이트와 contenteditable 쓰기가 같은 Range 매퍼를 사용하고, 표시 사각형은 입력 요소 경계와 모서리 안쪽으로 자른다.

NER 토큰 결과에 원문 오프셋이 제공되면 토큰 표면형 재검색보다 우선 사용한다. 긴 기록에서 모델이 자주 놓치는 명시적 `이름:`·`배우자:`·`자녀:`·`회사명:`·`학교:` 필드는 규칙 L2로 값 범위를 찾고, `없음`·`미상` 같은 빈 값은 제외한다. `카드번호:` 라벨이 있는 형식상 테스트 값과 `일생`·`년생` 표기도 문맥으로 인식한다. 근거 없이 확률 문턱을 올려 정상적인 낮은 점수 개체를 버리지 않는다. 원문→마스킹/일반화→원문과 반복 선택이 동일 기준 텍스트에서 재계산되는 회귀 테스트를 보강했다.

제공 모델의 `config.json`, tokenizer 두 파일, ONNX 가중치를 정해진 확장 모델 경로에 배치하고 로컬 추론을 확인했다. 제공된 ONNX와 현재 연결 모델의 SHA-256은 동일해 새 가중치 버전은 아니며, 활성 모델 식별자와 offscreen 연결은 그대로 유효하다.

주요 변경 파일: `extension/entrypoints/content/highlight.ts`, `extension/src/adapters/editor-write.ts`, `extension/src/engine/ner.ts`, `extension/entrypoints/content/watcher.ts`, `extension/tests/engine/ner.test.ts`, `extension/tests/engine/render-plan.test.ts`, `docs/04-client-implementation.md`, `docs/05-client-ner-integration.md`.

검증:

- `pnpm compile` — 통과.
- `pnpm test` — 통과, 14개 파일·168개 테스트.
- `pnpm build` — Chrome MV3 빌드 통과. 모델·tokenizer가 빌드 결과에 포함됨.
- 로컬 Transformers.js 추론 — 로컬 ONNX를 열고 가짜 일반 문장에서는 엔티티를 내지 않으며 주소 예시에서는 주소 토큰을 반환함.
- 실제 웹 편집기에서의 시각 확인과 마스킹/원문 반복 왕복은 브라우저 수동 검증을 수행하지 않음.
