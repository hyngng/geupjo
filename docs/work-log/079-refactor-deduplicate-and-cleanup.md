# 중복·고아 코드 정리와 편집기 측정 경로 통일

## 바꾼 것

- 고아 코드 제거
  - `extension/src/adapters/index.ts`, `extension/src/adapters/types.ts`, `extension/src/shared/sites.ts`: `findAdapter()`는 내용 스크립트가 `*://*/*`에 연결된 뒤 항상 참을 반환하는 빈 분기였다. 호출부와 함께 지웠다.
  - `extension/entrypoints/content/index.ts`: `findAdapter()` 호출 제거.
- 편집기 읽기 단일화
  - `extension/src/adapters/editorText.ts`: 읽기 전용 `readEditorText()`를 분리했다. `editor.ts`와 `editor-write.ts`가 각자 읽던 같은 구현을 하나로 합쳤다.
  - `extension/src/adapters/editor-write.ts`: 중복 `readText()` 제거, 양쪽 결과가 같던 삼항식 정리.
- 텍스트 컨트롤 미러 측정 단일화
  - `extension/src/adapters/textControlRects.ts`: `measureTextControlRects()`로 강조·스윕·메뉴 위치가 쓰던 미러 측정 코드 세 벌을 합쳤다.
  - `extension/entrypoints/content/highlight.ts`, `extension/entrypoints/content/ui.ts`: 공용 측정 함수 사용.
  - `extension/entrypoints/content/ui.ts`: `getDetectionRect()`의 `contenteditable` 계산을 텍스트 노드 길이 누적 대신 강조·쓰기와 같은 `createContentEditableRange()`로 바꿔 문단 경계에서 메뉴 위치가 어긋나던 문제를 없앴다.
- 공용 UI 중복 제거
  - `extension/src/shared/labels.ts`: 설정·인페이지 UI가 각자 두던 개인정보 유형 이름 표를 통합했다.
  - `extension/src/ui/useTheme.ts`: 팝업·설정 페이지의 같은 테마 훅을 통합했다.
  - `extension/entrypoints/popup/App.tsx`, `extension/entrypoints/options/OptionsApp.tsx`: 공용 모듈 사용.
- 이벤트·DOM 정리
  - `extension/entrypoints/content/watcher.ts`: `watchInput()`이 해제 함수를 반환하고 `MutationObserver`·이벤트 리스너를 정리한다. 연결이 끊긴 편집기의 상태를 지울 때 호출한다.
  - `extension/entrypoints/content/index.ts`: 중복 계산하던 `visibleDetections()` 호출을 `view.items`로 통합, 정리 함수 호출.
  - `extension/entrypoints/content/sendHook.ts`: 현재 편집기 텍스트와 draft 렌더 결과 비교를 `activeDraft()`로 통합.
  - `extension/src/adapters/editor.ts`: shadow 경계 부모 탐색을 `parentAcrossShadow()`로 분리하고 입력 요소 셀렉터 중복을 상수로 합쳤다.
  - `extension/src/adapters/visibleBounds.ts`, `extension/entrypoints/content/ui.ts`: shadow 경계를 넘는 조상 순회에 같은 헬퍼 사용.

## 왜

같은 규칙이 여러 파일에 복사돼 있어 한쪽만 고치면 UI 표시와 측정 결과가 어긋났다. 특히 메뉴 위치 계산의 `contenteditable` 오프셋 처리만 강조·쓰기와 달라 문단 경계에서 위치가 틀릴 수 있었다. 사용되지 않는 사이트 어댑터 간접층은 항상 참인 분기라 걷어냈다. 편집기 제거 시 리스너·옵저버를 남기지 않도록 정리 경로도 연결했다.

## 검증

- `corepack pnpm test`: 23개 파일, 210개 테스트 통과
- `corepack pnpm compile`: 통과
- `corepack pnpm build`: 통과
