# 애니메이션 입력 끼어들기·알약 상태 복원 수정

진행 중 선택이 있어도 새 애니메이션은 즉시 시작하고, 실제 편집기 쓰기는 최신 선택 순서로만 반영되게 했다. 메뉴를 여는 동작에서 이전 화면 상태를 다시 선택값으로 적용하던 경로도 없앴다.

수정 파일: `extension/entrypoints/content/ui.ts`, `extension/entrypoints/content/watcher.ts`, `docs/07-animation.md`.

검증: `extension`에서 `node_modules/.bin/tsc.cmd --noEmit`, `node_modules/.bin/vitest.cmd run` (5개 파일, 97개 통과), `node_modules/.bin/wxt.cmd build` 통과.

실제 브라우저에서 빠른 마우스 클릭을 반복하는 회귀 확인은 이 변경에서 다시 실행하지 않았다. 시나리오는 `docs/07-animation.md`에 기록했다.
