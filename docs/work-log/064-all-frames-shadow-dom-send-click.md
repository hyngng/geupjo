# iframe·열린 shadow root·form 밖 입력창 전송 클릭 감시 보완

## 바꾼 것

- 콘텐츠 스크립트에 `allFrames: true`를 켜 iframe 안 입력 폼도 감시한다.
- 입력 요소 수집·포커스 추적이 열린 shadow root를 통과한다(`collectOpenShadowRoots`, `composedPath`, `deepActiveElement`). 문서와 발견한 shadow root에 `MutationObserver`를 붙이고 `contenteditable`·`disabled`·`readonly`·`hidden` 속성 변화도 다시 훑는다.
- form 밖의 `textarea`·`input`도 같은 영역의 전송 버튼을 클릭하면 가로채도록 `canSubmitFrom()`을 추가했다. Enter 판별은 기존 `canSendFrom()`을 유지한다.

## 왜

- 입력 요소를 사이트별 셀렉터 없이 감시한다는 원칙에도 iframe, shadow DOM, form 없는 textarea/input의 전송 버튼 클릭이 빠져 있었다.

## 검증

- `pnpm test`, `pnpm compile`, `pnpm build` 통과.
- 실제 사이트와 shadow DOM/iframe을 쓰는 페이지에서의 수동 동작 확인은 하지 않았다.

## 남은 일

- 닫힌 shadow root 안 입력창은 브라우저·페이지 보안 경계상 접근할 수 없어 계속 지원 범위 밖이다.
