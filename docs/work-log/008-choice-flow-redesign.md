# 008. 선택 적용 흐름 재설계

## 무엇을 바꿨나

코너 메뉴에서 원문을 고르면 선택지가 사라지고, 가끔 입력창 글자까지 비어 보이던 문제를 근본 구조부터 다시 정리했다.

- 선택을 되돌리기 저널이 아니라 **기준 텍스트 + 항목별 결정**으로 저장한다. `renderPlan()`이 순수 함수로 기준에서 결과를 다시 만들고, 원문은 모든 항목을 `keep`로 바꾼 결정이다.
- `restoreTransitions()`·`originalRange()`·`inlineOriginalText`·`inlineChanges`·`inlineRenderedText`·`activeChoices`를 제거했다.
- 메뉴 열림 클래스를 여러 이벤트가 각자 고치던 구조를 없애고 UI 모듈이 단독 소유한다. 닫힌 shadow root 안쪽 클릭은 `composedPath()`로 감지해 메뉴를 닫지 않는다. 단어 메뉴도 같은 이유로 클릭이 사라지던 문제가 함께 해결됐다.
- 편집기 쓰기를 편집기별로 직렬화하고, 전환 애니메이션의 글자 색 복원을 참조 횟수로 관리한다. 빠르게 마스킹→원문을 눌러도 색이 투명하게 굳지 않는다.
- `contenteditable` 쓰기는 초점·선택 위치를 먼저 확인하고, 실패하면 원래 글자를 한 번 되돌린다. 쓰기 전 현재 텍스트를 다시 읽어 분석 대기 중에 입력한 글자를 잃지 않는다.
- 전송 확인 창도 같은 `renderPlan()`을 쓰고, `그대로`로 남긴 항목은 같은 값 개수만큼 재검사에서 뺀다.
- 코너 배지의 숫자는 현재 화면에 남은 민감 정보 수로 바꿨다. 마스킹하면 `✓`, 원문으로 되돌리면 다시 `1`이 된다.

자세한 동작은 [`../04-client-implementation.md`](../04-client-implementation.md) §2·§3에 있다.

## 왜

- 원문이 "저널 되돌리기"여서 스냅샷이 없으면 아무 일도 하지 않고, 성공해도 `hasChanges`가 거짓이 되어 배지가 숨을 수 있었다.
- document의 `pointerdown`이 closed shadow root 안쪽 클릭을 바깥 클릭으로 오판해 메뉴를 닫았다. 커서가 안에 있는 동안 `mouseenter`가 다시 안 일어나 hover로 펼쳐지지 않았다.
- 적용 기준이 라이브 편집기가 아니라 마지막 분석 시점 텍스트여서 400ms idle 시간 안에 친 글자가 사라질 수 있었다.
- 전환이 겹치면 두 번째가 `transparent`를 원래 색으로 저장해 글자가 보이지 않은 채 남았다.

## 바꾼 파일

- `extension/src/engine/transform.ts`: `decisionKey`, `renderPlan`, `diffEdits`, `mapRange` 추가. `applyChoices`는 얇은 래퍼로 유지
- `extension/entrypoints/content/state.ts`: `Draft` 모델, `draft` 필드
- `extension/entrypoints/content/watcher.ts`: `analyzeSync` 분리, 외부에서 바뀐 글자면 draft 폐기
- `extension/entrypoints/content/ui.ts`: 메뉴 상태 단독 소유, composedPath 판정, 쓰기 직렬화, 색 참조 횟수
- `extension/entrypoints/content/index.ts`: 선택 핸들러 하나로 통합, 기준 텍스트 갱신, 배지 카운트 기준 변경
- `extension/entrypoints/content/sendHook.ts`: `renderPlan` 사용, keep 항목 개수 처리
- `extension/src/adapters/editor.ts`: `queueEditorWrite`, 붙여넣기 전제 조건 검사와 실패 복구
- `extension/tests/engine/render-plan.test.ts`: 신규 테스트
- 문서: `04` §1~§3

## 검증

- `corepack pnpm compile`, `corepack pnpm test`(5개 파일·97개), `corepack pnpm build` 통과.
- 로컬 빌드를 Edge에 싣고 CDP로 확인했다.
  - hover로 메뉴 열림 → shadow 내부 `pointerdown` 후에도 `open` 유지
  - 마스킹 → `contact 010-****-****`, 배지 `✓`, 메뉴 유지
  - 원문 → `contact 010-1234-5678`, 배지 `1`, 메뉴 유지, 입력창 색 정상
  - 마스킹 후 120ms 안에 원문 클릭 → 원문 복원, 색 투명화 없음
  - 단어 메뉴 버튼 클릭 → 마스킹 적용
  - 분석 대기 중에 ` END`를 덧붙이고 바로 마스킹 → `contact 010-****-**** END` 유지
  - Enter → 확인 창 열림, "적용 후 전송" → 창 닫힘, 확장 콘솔 오류 0건

## 남은 일

- `generalize()`가 규칙을 제공하지 않는 종류(cards·계좌·여권)는 여전히 마스킹으로 대체된다. 코너 메뉴에서 일반화 버튼을 비활성화하는 UI는 다음 작업이다.
- L2 탐지 종류의 원문 복원은 NER이 연결된 뒤 다시 확인한다. 현재 `NER_ENABLED = false`다.
