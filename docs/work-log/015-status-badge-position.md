# 상태 배지를 입력창 왼쪽으로 이동

오른쪽 마이크·전송 툴바와 간격이 좁아 보이던 상태 배지를 입력창 왼쪽 아래 바깥으로 옮겼다. 전체 메뉴는 기본 오른쪽으로 펼치고, 화면 오른쪽 공간이 부족하면 왼쪽으로 바꾼다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `docs/04-client-implementation.md`

## 검증

- `extension/node_modules/.bin/tsc.cmd --noEmit`
- `extension/node_modules/.bin/vitest.cmd run`
- `extension/node_modules/.bin/wxt.cmd build`

## 남은 일

- 지원 사이트에서 툴바와의 간격 및 화면 가장자리 배치를 확인한다.
