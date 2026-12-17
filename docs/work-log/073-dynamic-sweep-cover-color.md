# 잉크 스윕 덮개 색을 페이지 배경에 맞추기

## 바꾼 것

- `extension/entrypoints/content/inkColor.ts`를 추가해 편집기 뒤의 배경 레이어를 합성하는 순수 함수를 분리했다. 투명한 층은 건너뛰고, 반투명 층은 아래 불투명 층에 합성하며, 그라데이션·배경 이미지가 있거나 불투명한 바탕색을 찾지 못하면 `null`을 반환한다.
- `extension/entrypoints/content/ui.ts`의 `readCoverColor()`가 편집기부터 조상과 Shadow DOM host를 따라 올라가 계산한 배경색을 `.sweep-layer`의 `--ink-cover` 변수에 넣는다. 스윕 위치를 다시 잴 때마다 갱신한다.
- `.ink-bar` 덮개 배경은 `var(--ink-cover, #f7f8fa)`(다크 테마는 `var(--ink-cover, #17181b)`)을 써서, 계산한 색이 없으면 라이트·다크 기존 색상으로 폴백한다.
- `extension/tests/content/inkColor.test.ts`에 불투명 배경, 투명 배경 건너뛰기, 반투명 합성, 그라데이션·이미지 폴백, 미해석 색 폴백 테스트를 추가했다.
- `docs/07-animation.md`, `docs/10-client-spec.md`의 덮개 색 설명을 갱신했다.

## 왜

잉크 스윕 덮개가 확장 창 배경색과 같은 고정색이라 페이지나 편집기 배경이 다른 사이트에서는 덮개 경계가 드러났다. 페이지의 실제 배경색을 따라가 덮개가 자연스럽게 배경에 녹아들게 한다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`

## 남은 일

- 실제 지원 사이트(라이트·다크, 사용자 지정 배경)에서 잉크 스윕 덮개 표시를 브라우저로 눈으로 확인한다.
