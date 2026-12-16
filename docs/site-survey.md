# 사이트 조사표

입력 요소와 전송 트리거를 찾는 규칙의 단일 출처다. 규칙을 바꾸면 `extension/src/adapters/editor.ts`와 이 표를 함께 고친다. **호스트별 접근 제한이나 사이트별 입력창 셀렉터는 두지 않는다.**

## 찾는 규칙

**입력 요소** (`collectTextEntries`)

- `textarea`, 글자를 받는 `input`(`text`·`search`·`email`·`tel`·`url`·`password`·`number`), `contenteditable` 호스트
- 화면에 보이고, `disabled`·`readonly`가 아닌 것. `contenteditable` 자식은 부모로 합친다
- 최상위 문서뿐 아니라 모든 iframe(`allFrames`)과 열린 shadow root 안의 요소도 찾는다. 닫힌 shadow root는 페이지 밖에서 접근할 수 없어 제외한다
- 화면이 바뀌거나(`MutationObserver`: 자식·`contenteditable`·`disabled`·`readonly`·`hidden` 속성) 포커스가 들어올 때(`focusin`, `composedPath`) 다시 찾는다. 열린 shadow root도 관찰 대상에 등록한다

**파일 첨부 트리거** (`fileWatcher.ts`)

- 모든 웹페이지의 `input[type=file]`을 대상으로 한다. 채팅 첨부만 고르는 사이트별 셀렉터는 두지 않는다
- `window` capture에서 `change`·`input`·`drop`·`paste`를 본다
- `preventDefault`·`stopPropagation`을 하지 않는다. 사이트 업로드 흐름을 바꾸지 않는다
- File 객체는 이벤트 리스너 안에서 동기적으로 꺼내고, `WeakSet<File>`로 `change`·`input` 중복을 막는다
- 검사 대상 종류·인코딩·상한은 [`08-file-scan.md`](08-file-scan.md)에 있다

**전송 트리거** (`sendHook.ts`)

- **Enter**: 커서가 편집기 안에 있고, form 안이거나 `contenteditable` 편집기의 전송 컨트롤이 있을 때 검사한다. Shift+Enter와 한글 조합 중 Enter는 제외. 여러 줄 `textarea`의 일반 Enter는 줄바꿈으로 두며, 단일 행 또는 Ctrl/Meta+Enter를 전송으로 본다.
- **form 제출**: 편집기가 들어 있는 form의 `submit`
- **클릭**: 그 편집기의 전송 컨트롤로 판별된 버튼. form 밖의 `textarea`·`input`도 같은 영역에 전송 컨트롤이 있으면 클릭을 가로챈다(Enter 규칙은 기존대로 form 안 또는 `contenteditable`만)

**전송 컨트롤** (`findSendControl`)

1. form 안의 `button[type="submit"]`·`input[type="submit"]` — 숨겨져 있어도 전송 버튼이다
2. form이 없으면 편집기와 같은 영역에서 **마지막으로 보이는, `aria-haspopup`이 없는 버튼**

## 사이트별 형태

| 사이트 | 입력 형태 | 전송 방식 |
| --- | --- | --- |
| ChatGPT | 첫 화면은 `textarea`, 로그인 후 대화 화면은 `contenteditable` | form 제출 |
| Gemini | `contenteditable` | 버튼 클릭 (form 없음) |
| Claude | 로그인 후 대화 화면은 `contenteditable` | 버튼 클릭 |

ChatGPT 첫 화면의 `textarea`는 폼 안에 있고, Enter를 누르면 `/unauth-mweb/conversation`으로 실제 전송된다. 로그아웃 상태도 보호 대상이다.

## 지킨 규칙

- 화면 문구(`aria-label`, `placeholder`)는 판별에 쓰지 않는다. 언어 설정에 따라 바뀐다.
- 디자인용 class는 쓰지 않는다. 사이트 업데이트 때 자주 바뀐다.
- 태그·속성·DOM 순서처럼 구조적인 단서만 쓴다.
- `textarea`·`input`은 밑줄을 그릴 수 없어 배지만 표시한다. `contenteditable`은 밑줄과 배지를 함께 표시한다.

## 주의할 점

- 페이지가 메시지를 보내 입력칸을 교체하면 DOM 변화를 관찰해 새 요소를 찾아 감시한다.
- Gemini는 답변 생성 중 전송 버튼이 '중지' 버튼으로 바뀐다. 버튼 클릭과 Enter 키를 함께 가로채 보완한다.
- 전송 버튼을 "마지막으로 보이는 버튼"으로 고르므로, 사이트가 전송 버튼 뒤에 다른 버튼을 두면 오탐할 수 있다. 그때는 전송 버튼 판별 규칙만 고친다.
- 파일 첨부가 `showOpenFilePicker`·닫힌 shadow DOM에서 일어나면 현재 수집 규칙으로는 잡지 못한다. iframe은 `allFrames`로 각 프레임에 같은 감시를 붙인다.
- 테스트에는 가짜 값(`010-1234-5678` 등)만 사용했다. 확인한 시나리오는 `04-client-implementation.md` §7에 있다.

글자를 입력칸에 쓰는 방법과 그렇게 정한 이유는 [`04-client-implementation.md`](04-client-implementation.md) §2에 있다.
