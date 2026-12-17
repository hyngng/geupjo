# 입력값 변경·제거 후 강조 잔상 제거

## 바꾼 것

- `extension/entrypoints/content/highlight.ts`
  - 강조 좌표를 측정한 텍스트와 현재 편집기 텍스트가 다르면 이전 표시를 남기지 않고 제거한다.
  - 입력 요소의 `input` 처리에서 확장이 쓰는 중일 때만 표시를 보존하고, 사용자·사이트가 일으킨 입력은 이전 표시를 제거한다.
  - 문서 DOM 변경을 감시해 값이 바뀌거나 입력 요소가 사라진 강조를 즉시 제거한다.
  - 입력 요소별 강조 제거 API `clearHighlight()`를 추가했다.
- `extension/entrypoints/content/watcher.ts`
  - `contenteditable`이 `input` 이벤트 없이 DOM을 바꾸는 경우(전송 후 비우기, 사이트의 초안 교체) 현재 텍스트로 다시 분석해 강조·배지를 맞춘다. 한글 조합 중, 입력 대기 중, 확장 쓰기 중에는 건드리지 않는다.
- `extension/entrypoints/content/sendHook.ts`
  - 전송 쓰기 동안 `pendingWrites`로 확장 쓰기 상태를 표시하고, 전송 직후 사이트가 입력값을 직접 비우는 경우에도 현재 텍스트로 다시 맞춘다.
- `extension/entrypoints/content/index.ts`
  - 연결이 끊긴 입력 요소의 상태를 정리할 때 강조 레이어도 함께 제거한다.
- `docs/04-client-implementation.md`, `docs/07-animation.md`: 강조 수명 규칙을 반영했다.

## 왜

강조 레이어는 측정 당시의 편집기 텍스트를 기준으로 사각형 좌표를 계산한다. 기존 코드는 텍스트가 달라지면 그리기를 중단하기만 하고 기존 사각형을 유지했다. 그래서 사이트가 `input` 이벤트 없이 입력값을 비우거나 편집기를 제거하거나 `contenteditable` DOM을 교체하면, 더 이상 존재하지 않는 텍스트 위치에 강조 사각형이 화면에 남았다. 상태와 화면을 현재 편집기 텍스트에서 다시 계산하도록 바꿔 잔상을 없앴다.

## 검증

- `corepack pnpm test`
- `corepack pnpm compile`
- `corepack pnpm build`
