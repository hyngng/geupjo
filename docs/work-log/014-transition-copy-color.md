# 텍스트 전환 오버레이 글자색 고정

입력창 글자를 투명하게 바꿀 때 오버레이에 복사한 글자색도 투명해지던 문제를 수정했다. `getComputedStyle()` 객체 대신 필요한 스타일 값을 불변 문자열로 보관한다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `docs/07-animation.md`

## 검증

- `extension/node_modules/.bin/tsc.cmd --noEmit` — 통과
- `extension/node_modules/.bin/vitest.cmd run` — 5개 파일, 97개 테스트 통과
- `extension/node_modules/.bin/wxt.cmd build` — Chrome 확장 빌드 통과

## 남은 일

- 지원 사이트 편집기에서 실제 애니메이션을 눈으로 확인한다.
