# 사이트 조사표 (Step 2)

조사일: 2026-12-06 · 조사 방법: Chrome 개발자도구 Console에서 직접 확인
코드 위치: `extension/src/adapters/index.ts` (셀렉터를 바꾸면 이 표도 같이 고칠 것)

## 결과

| 사이트 | 입력칸 셀렉터 | 편집기 종류 | 전송 버튼 셀렉터 | 바꾼 값 전송됨? |
| --- | --- | --- | --- | --- |
| ChatGPT | `div.ProseMirror[contenteditable="true"]` | contenteditable (ProseMirror) | `form:has(div.ProseMirror[contenteditable="true"]) button[type="submit"]` | 성공 |
| Gemini | `div.ql-editor[contenteditable="true"]` | contenteditable (Quill) | `button:has(mat-icon[fonticon="arrow_upward"])` (form 없음) | 성공 |
| Claude | `div[data-testid="chat-input"][contenteditable="true"]` | contenteditable (Tiptap/ProseMirror) | `button[data-testid="chat-input-send"]` | 성공 |

## 입력칸에 글자를 쓰는 방법

세 사이트 모두 아래 방식으로 바꾼 글자가 실제로 전송되는 것을 확인했다.

1. 입력칸에 focus
2. `document.execCommand('selectAll')`로 전체 선택
3. 50ms 대기 (편집기가 선택을 알아차릴 시간. 없으면 덮어쓰지 않고 뒤에 이어 붙음)
4. `DataTransfer`에 텍스트를 담아 `paste` 이벤트 발생

`execCommand('insertText')`는 쓰지 않는다. ChatGPT에서 `010-****-****`의 `**`가 마크다운 굵은 글씨로 바뀌어 `010-34-5`처럼 깨졌다.

## 셀렉터를 고를 때 지킨 규칙

- `aria-label`, `placeholder` 같은 화면 문구는 쓰지 않는다. 언어 설정에 따라 바뀐다.
- 디자인용 class(`mdc-...`, `_6wz0w` 등)는 쓰지 않는다. 사이트 업데이트 때 자주 바뀐다.
- `data-testid`, 편집기 라이브러리 이름(`ProseMirror`, `ql-editor`), 아이콘 이름처럼 잘 안 바뀌는 단서를 쓴다.

## 주의할 점

- 세 사이트 모두 메시지를 보내면 입력칸을 새로 만든다. 한 번 찾은 입력칸을 계속 쓰면 안 되고 화면이 바뀔 때마다 다시 찾아야 한다 (Step 4 MutationObserver).
- Gemini는 답변 생성 중 전송 버튼이 '중지' 버튼으로 바뀐다. 버튼 가로채기와 함께 Enter 키 가로채기로 보완한다.
- 테스트에는 가짜 값(`010-1234-5678` 등)만 사용했다.

## 변경 기록

- 2026-12-06: 최초 조사. 세 번째 지원 사이트를 뤼튼에서 Claude로 변경.
