# 사이트 조사표

입력 요소와 전송 트리거를 찾는 규칙의 단일 출처다. 규칙을 바꾸면 `extension/src/adapters/editor.ts`와 이 표를 함께 고친다. **사이트별 입력창 셀렉터는 두지 않는다.**

## 찾는 규칙

**입력 요소** (`collectTextEntries`)

- `textarea`, 글자를 받는 `input`(`text`·`search`·`email`·`tel`·`url`·`password`·`number`), `contenteditable` 호스트
- 화면에 보이고, `disabled`·`readonly`가 아닌 것. `contenteditable` 자식은 부모로 합친다
- 화면이 바뀔 때마다(`MutationObserver`)와 포커스가 들어올 때(`focusin`) 다시 찾는다

**전송 트리거** (`sendHook.ts`)

- **Enter**: 커서가 편집기 안에 있고, form 안이거나 `contenteditable` 채팅 편집기일 때만. Shift+Enter와 한글 조합 중 Enter는 제외. form 밖의 `input`·`textarea`는 Enter를 건드리지 않는다(검색·줄바꿈일 수 있음)
- **form 제출**: 편집기가 들어 있는 form의 `submit`
- **클릭**: 그 편집기의 전송 컨트롤로 판별된 버튼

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

- 세 사이트 모두 메시지를 보내면 입력칸을 새로 만든다. 한 번 찾은 입력칸을 계속 쓰지 않고 화면이 바뀔 때마다 다시 찾는다.
- Gemini는 답변 생성 중 전송 버튼이 '중지' 버튼으로 바뀐다. 버튼 클릭과 Enter 키를 함께 가로채 보완한다.
- 전송 버튼을 "마지막으로 보이는 버튼"으로 고르므로, 사이트가 전송 버튼 뒤에 다른 버튼을 두면 오탐할 수 있다. 그때는 전송 버튼 판별 규칙만 고친다.
- 테스트에는 가짜 값(`010-1234-5678` 등)만 사용했다. 확인한 시나리오는 `04-client-implementation.md` §7에 있다.

글자를 입력칸에 쓰는 방법과 그렇게 정한 이유는 [`04-client-implementation.md`](04-client-implementation.md) §2에 있다.
