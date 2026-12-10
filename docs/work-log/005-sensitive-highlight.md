# 민감 정보 강조·메뉴 상태·문구 조정

인라인 대안 메뉴의 마스킹 문구를 통일하고 민감 정보 용어를 UI에 반영했다. 감지된 텍스트에는 반투명한 빨간 배경과 2px 불투명 밑줄을 적용했다. 메뉴 내 포커스 이동과 포인터가 메뉴 위에 있는 상태를 고려해 버튼 선택 뒤에도 메뉴가 접히지 않게 했다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `extension/entrypoints/content/highlight.ts`
- `extension/entrypoints/content/sendHook.ts`
- `extension/entrypoints/options/OptionsApp.tsx`
- `docs/04-client-implementation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit` — 통과
- `node_modules/.bin/vitest.cmd run` — 4개 파일, 81개 테스트 통과
- `node_modules/.bin/wxt.cmd build` — Chrome MV3 빌드 성공

## 남은 일

- 실제 지원 사이트에서 메뉴 버튼을 누른 채 호버 유지와 밑줄 배경 렌더링을 확인한다.
