# 이동 선택 알약 메뉴

코너 메뉴에 원문·마스킹·일반화를 항상 표시하고, 현재 선택 뒤에서 알약 표시가 이동하게 했다. 편집기 변경 결과를 반영한 뒤에도 선택 상태를 보존하고, 사용자가 직접 편집하면 원문 상태로 초기화한다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `docs/04-client-implementation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit` — 통과
- `node_modules/.bin/vitest.cmd run` — 4개 파일, 81개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 성공

## 남은 일

- 실제 지원 사이트에서 포인터를 둔 채 선택을 누르는 동작과 알약 위치를 확인한다.
