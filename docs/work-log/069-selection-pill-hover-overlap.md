# 선택 알약과 호버 배경 겹침 제거

## 바꾼 것

- 입력창의 코너 메뉴·개별 항목 메뉴에서 세그먼트 선택지 버튼(`.segmented-control-option`)에 hover 배경을 주던 규칙을 제외했다. 라이트·다크 테마 모두 선택 알약(`.segmented-control-pill`)만 배경을 그린다.
- 다크 테마의 `:host([data-theme="dark"]) .corner button:hover` 규칙이 선택지 hover에까지 적용되어 선택 알약 위에 버튼 hover 배경이 겹치던 문제를 고쳤다.
- `docs/07-animation.md`에 선택지 hover 배경을 그리지 않고 선택 알약만 표시한다는 규칙을 추가했다.

## 왜

선택된 항목 위에 마우스를 올리면 알약 배경과 버튼 hover 배경이 두 겹으로 보였다. 배경 알약은 선택된 항목에만 표시되어야 한다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`

## 남은 일

- 실제 지원 사이트에서 라이트·다크 테마의 배지 메뉴와 개별 항목 메뉴 hover 상태를 눈으로 확인한다.
