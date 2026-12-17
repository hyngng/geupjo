# 최종 L2 모델 교체와 후처리 적용

## 바꾼 것

- 모델 교체
  - `extension/entrypoints/offscreen/main.ts`: 모델 ID를 `l2-onnx-aug-birth-addr-school-final-e6-1215-1131`로 바꿨다.
  - 받은 zip의 `config.json`·`tokenizer.json`·`tokenizer_config.json`과 `onnx/model.onnx`를 `extension/public/models/l2-onnx-aug-birth-addr-school-final-e6-1215-1131/`에 두고 이전 3차 모델 폴더는 로컬에서 지웠다. 모델 파일은 Git 추적 대상이 아니다.
- 후처리 구현
  - `extension/src/engine/nerPostprocess.ts`: `refineNerSpans()` 추가. `model/scripts/ref_infer.py`와 같은 순서로 직장명(`COMPANY`) 제거 → 생년월일 끝 조사 자르기 → 단어·숫자 경계에서 잘린 구간 버리기 → 문맥 규칙(숫자 없는 주소를 이름·학교명으로 바꾸거나 버리기, 장소·일반명사 학교명 버리기)과 구간 넓히기(성 한 글자 이름, 짧게 끊긴 학교명)를 적용한다.
  - `extension/entrypoints/offscreen/main.ts`: 문장별 BIO 디코딩 결과를 `refineNerSpans()`에 통과시킨 뒤 content script로 보낸다.
- 테스트
  - `extension/tests/engine/ner-postprocess.test.ts`: 직장명 제거, 생년월일 조사, 경계 버리기, 문맥 규칙, 구간 넓히기와 `model-handoff.md` 5절 예문 18개를 파이썬 참고 구현과 같은 결과로 고정했다.
- 문서
  - `docs/06-model-handoff.md`, `docs/05-client-ner-integration.md`, `docs/04-client-implementation.md`, `docs/09-architecture-diagrams.md`: 최종 모델 경로와 후처리·완료 상태 반영.

## 왜

최종 모델은 직장명을 포함해 예측하고 구간 끝에 조사가 붙거나 짧은 이름·학교명으로 끊긴다. 이 후처리를 빼면 웹 입력 평가의 재현율·정밀도(95.2% / 97.4%)가 나오지 않고 직장명도 화면에 나간다. 후처리를 순수 엔진 모듈로 분리해 DOM·브라우저 API 없이 회귀 테스트로 결과를 고정했다.

## 검증

- `corepack pnpm test`: 22개 파일, 205개 테스트 통과
- `corepack pnpm compile`: 통과
- `corepack pnpm build`: 통과. 빌드 출력에 최종 모델만 포함됨
- 최종 모델을 Transformers.js로 직접 실행한 임시 통합 확인(커밋하지 않음): `model-handoff.md` 5절 예문 18개 모두 `model/scripts/ref_infer.py`의 최종 결과와 일치. Node 기준 모델 로딩 약 0.92초, 문장당 평균 약 9.4ms, RSS 약 141MB
- 모델 PR #22(`feature/web-eval-postprocess`) 문서·스크립트 변경을 `main`에 병합한 뒤 작업 브랜치에 반영
