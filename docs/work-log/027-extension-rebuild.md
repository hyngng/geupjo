# 027. 확장 UI·범위 쓰기·파일 검사 재구성

팝업과 전용 설정 창을 실제 설정·저장소에 연결하고, 반복해서 실패하던 전체 입력 재작성 경로를 편집기별 검증 범위 트랜잭션으로 교체했다. 모든 웹페이지로 동작 범위를 넓히고 텍스트·PDF 파일 검사 결과를 입력창에 건수로 안내한다. 관련 동작 계약은 `AGENTS.md`, `docs/03-client-architecture.md`, `docs/04-client-implementation.md`, `docs/07-animation.md`, `docs/08-file-scan.md`, `docs/site-survey.md`에 있다.

주요 변경 파일: `extension/entrypoints/popup/App.tsx`, `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/ui.ts`, `extension/entrypoints/content/fileWatcher.ts`, `extension/entrypoints/content/sendHook.ts`, `extension/entrypoints/content/highlight.ts`, `extension/src/adapters/editor-write.ts`, `extension/src/adapters/editor.ts`, `extension/src/files/pdf.ts`, `extension/src/shared/storage.ts`, `extension/src/shared/types.ts`, `extension/wxt.config.ts`, `extension/package.json`, `extension/pnpm-lock.yaml`.

검증:

- `pnpm compile` — 통과 (`tsc --noEmit`).
- `pnpm test` — 통과, 13개 파일·157개 테스트.
- `pnpm build` — Chrome MV3 프로덕션 확장 빌드 통과.
- 빌드 산출물 확인 — 매니페스트에 `*://*/*`, 콘텐츠 스크립트 68.82KB, PDF 파서·worker 및 ONNX 파일이 확장 자산으로 생성됨.

실제 호스트 웹앱의 프레임워크 기반 편집기에서 여러 번 전환·undo·스크롤을 수동 검증하지 않았다. 컴파일·단위 테스트·빌드만으로 사이트별 `contenteditable` 동작을 보증하지 않는다. PDF 이미지 OCR과 `.docx`·`.xlsx`·`.hwpx` 검사는 지원하지 않는다.
