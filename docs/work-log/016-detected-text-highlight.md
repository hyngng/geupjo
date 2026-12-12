# 016. 감지 텍스트 배경 강조 통일

## 무엇을 바꿨나

감지된 글자의 배경을 두 편집기 종류 모두 **빨강 50%**(`rgba(217, 48, 37, .5)`)로 강조한다.

- `contenteditable`: 기존 CSS Custom Highlight 규칙의 배경색을 상수 하나로 묶었다. 밑줄은 그대로다.
- `textarea`·텍스트 `input`: 글자 노드가 없어 Highlight API를 쓸 수 없으므로, 같은 글꼴·여백의 보이지 않는 복제본으로 감지 구간의 사각형을 재어 닫힌 shadow 레이어에 배경만 겹친다. 여러 줄이면 줄마다 사각형을 만든다.
- 스크롤·화면 크기 변경 시 사각형을 다시 재고, 사용자가 그 사이에 글자를 직접 고치면 표시하지 않는다. 전환·배지 레이어 아래에 둬서 UI를 가리지 않는다.

정본 규칙은 [`../04-client-implementation.md`](../04-client-implementation.md) §2에 있다.

## 왜

`contenteditable`에는 이미 반투명 빨간 배경이 있었지만, ChatGPT에서 쓰이는 `textarea`에는 배지와 밑줄만 있어 어떤 글자가 감지됐는지 화면에서 바로 알 수 없었다. 색을 한 곳에서 정의해 두 방식의 강조가 어긋나지 않게 했다.

## 바꾼 파일

- `extension/entrypoints/content/highlight.ts`: 텍스트 입력용 사각형 레이어 추가, 배경색 상수 공유, 스크롤·리사이즈 재측정
- 문서: `docs/04-client-implementation.md` §2

## 검증

- `corepack pnpm compile`, `corepack pnpm test`(5개 파일·97개), `corepack pnpm build` 통과.
- Edge + CDP 실측:
  - `textarea`에 가짜 전화번호를 넣으면 감지 구간에 사각형 1개, 계산된 배경 `rgba(217, 48, 37, 0.5)`
  - 사각형 위치가 별도로 잰 감지 구간 위치와 일치(`x 124 / y 165 / w 110 / h 22`)
  - 마스킹 선택 뒤에는 감지가 남지 않아 사각형 0개, 원문으로 되돌리면 다시 1개
  - 여러 줄 입력에서 두 번째 줄의 감지 구간에 사각형이 정확히 위치
  - 확장 콘솔 오류 0건

## 남은 일

- `contenteditable`의 `innerText`와 텍스트 노드 길이가 다른 경우(줄바꿈 등)는 기존 TODO가 남아 있다.
