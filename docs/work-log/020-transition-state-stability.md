# 020. 전환 중 최신 입력·레이아웃 동기화 안정화

## 무엇을 바꿨나

빠른 선택이나 직접 입력이 contenteditable의 붙여넣기 대기 중 오래된 쓰기를 취소하도록 최신 상태 검사를 추가했다. 애니메이션 끼어들기 판정을 실제 CSS 이동 종료 시각에 맞추고, 전환 레이어는 편집기의 스크롤·리사이즈·제거 상태를 따라가도록 정리했다.

## 바꾼 파일

- `extension/src/adapters/editor.ts`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/ui.ts`
- `extension/tests/engine/render-plan.test.ts`
- `docs/07-animation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit -p tsconfig.json` — 통과
- `node_modules/.bin/vitest.cmd run` — 6개 파일, 101개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 통과
- `git diff --check` — 통과

## 남은 일

- 지원 사이트에서 빠른 연속 선택·직접 입력·스크롤 중의 화면 동작을 실제 브라우저로 확인하지 않았다.
