# 메뉴 펼침·글자 전환 애니메이션

코너 메뉴가 원의 왼쪽으로 펼쳐지고, 선택한 가림·일반화 대안은 입력 내용을 덮는 미러 층에서 위·아래로 교체되도록 했다. 여러 항목은 70ms 간격으로 시작하며, 운영체제의 동작 줄이기 설정이 켜져 있으면 즉시 반영한다. 전체 원문 복원도 항목별 전환을 거친다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/entrypoints/content/watcher.ts`
- `extension/src/engine/transform.ts`
- `docs/04-client-implementation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit` — 통과
- `node_modules/.bin/vitest.cmd run` — 4개 파일, 81개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 성공
- 실제 지원 사이트 화면에서 편집기별 텍스트 정렬과 전환은 확인하지 않았다.

## 남은 일

- 실제 지원 편집기에서 오버레이 줄바꿈·스크롤 위치와 메뉴 애니메이션을 확인한다.
- 처리한 항목별 원문 복원을 추가한다.
