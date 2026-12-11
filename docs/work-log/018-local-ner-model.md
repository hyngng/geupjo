# 로컬 ONNX NER 모델과 일반화 연결

전달된 토큰 분류 모델을 offscreen 추론에 연결했다. 예측한 `NAME`, `ADDRESS`, `SCHOOL`, `COMPANY`, `BIRTH`를 기존 탐지·일반화 타입으로 변환하고 모델·개인 입력은 외부로 보내지 않는다. 모델과 tokenizer 파일은 Git에서 제외한다.

## 변경 파일

- `extension/entrypoints/offscreen/`
- `extension/entrypoints/background.ts`
- `extension/entrypoints/content/watcher.ts`
- `extension/src/engine/ner.ts`
- `extension/src/shared/messages.ts`
- `extension/src/engine/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/entrypoints/options/OptionsApp.tsx`
- `extension/public/wasm/` (ONNX Runtime Web loader asset)
- `extension/tests/engine/ner.test.ts`
- `docs/03-client-architecture.md`
- `docs/05-client-ner-integration.md`
- `docs/06-model-handoff.md`

## 검증

- Transformers.js로 원격 모델 로딩을 끈 상태에서 ONNX 모델 로딩과 가짜 문장 추론 확인
- `extension/node_modules/.bin/tsc.cmd --noEmit` — 통과
- `extension/node_modules/.bin/vitest.cmd run` — 6개 파일, 100개 테스트 통과
- `extension/node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 통과 (43.23MB, 모델/WASM 각 1개 포함)
- `git check-ignore`와 `git ls-files` — 모델·tokenizer 파일 추적 제외 확인

## 남은 일

- 지원 사이트에서 offscreen 초기화·모델 응답·DevTools Network 요청 0건을 확인한다.
