# 001. 입력 요소·전송 자동 탐색

## 무엇을 바꿨나

사이트별 입력창·전송 버튼 셀렉터를 없애고, 화면에서 글자를 받는 모든 요소를 구조로 찾아 감시하도록 바꿨다. ChatGPT·Gemini·Claude 어디서든, 로그인 전후 화면이나 DOM 개편과 상관없이 같은 규칙이 적용된다.

| 영역 | 바뀐 점 |
| --- | --- |
| 입력 탐색 | `textarea`, 글자를 받는 `input`, `contenteditable` 호스트를 화면에서 모두 수집 |
| 감시 시점 | 최초 로드, `MutationObserver`(150ms 묶음), `focusin` |
| 상태 | 편집기마다 `DocumentState`를 따로 둬 글자·탐지·치환 맵이 섞이지 않음 |
| 전송 | Enter, form `submit`, 전송 컨트롤 클릭 |
| 마스킹 입력 | `contenteditable`은 paste, `textarea`·`input`은 프로토타입 setter + `input` 이벤트 |
| 표시 | 입력 요소마다 배지, `contenteditable`은 밑줄까지 |

판별 규칙 자체는 [`../site-survey.md`](../site-survey.md)에, 구현 설명은 [`../04-client-implementation.md`](../04-client-implementation.md)에 있다. 이 기록에는 결정 이유와 검증만 남긴다.

## 왜

- ChatGPT 비로그인 첫 화면은 `textarea`인데, 기존 셀렉터 표는 로그인 후 대화 화면만 알고 있어 보호되지 않았다.
- 사이트가 DOM을 바꾸면 셀렉터를 다시 조사해야 했고, 로그인 전후 화면이 다르면 같은 사이트를 두 벌로 관리해야 했다.
- "화면에 있는 글자 입력란은 모두 검사한다"가 개인정보 도구로서 더 설명하기 쉽고, 사이트 업데이트에도 덜 깨진다.

## 바꾼 파일

- `extension/src/adapters/editor.ts` (신규): 입력 요소 탐색, 읽기·쓰기, 전송 영역·전송 컨트롤 판별, 재전송
- `extension/src/adapters/index.ts`, `types.ts`: 사이트별 셀렉터 제거. 지원 호스트 목록만 `src/shared/sites.ts`에서 가져옴
- `extension/entrypoints/content/index.ts`: 편집기별 상태 맵, 재탐색, 포커스 처리, 배지·밑줄 연결
- `extension/entrypoints/content/sendHook.ts`: capture 단계 Enter·클릭·submit 가로채기와 마스킹 후 재전송
- `extension/entrypoints/content/watcher.ts`, `highlight.ts`, `ui.ts`: 편집기 인자 추가, 입력 요소별 배지
- 문서: `docs/site-survey.md` 재작성, `docs/03`·`04`·`05`·`README.md`, `AGENTS.md`

## 고친 문제

| 문제 | 원인 | 해결 |
| --- | --- | --- |
| Gemini에서 Enter가 그대로 전송됨 | 화면 밖 `div.ql-clipboard[contenteditable]`까지 세어 전송 영역을 못 찾음 | 보이는 입력 요소만 세도록 수정 |
| form 밖 일반 `input`에서 Enter를 가로챔 | 모든 입력 요소를 전송 가능으로 봄 | form 안이거나 `contenteditable` 채팅 편집기일 때만 Enter를 잡음 |
| 입력 요소가 여러 개인 form에서 엉뚱한 값을 씀 | form 안 첫 입력 요소를 골랐음 | 포커스된 입력 요소를 우선 |

## 검증

- `corepack pnpm compile`, `corepack pnpm test`(78개), `corepack pnpm build` 통과.
- 로컬 빌드를 Edge에 싣고 CDP로 실제 사이트를 조작했다. 가짜 값 `010-1234-5678`만 사용했다.
- 확인한 시나리오와 결과는 [`../04-client-implementation.md`](../04-client-implementation.md) §7에 있다.
- 핵심 결과: ChatGPT `textarea`·Gemini `contenteditable` 모두 전송이 멈추고, 확인 후 `010-****-****`로 전송됐다. 개인정보가 없는 문장은 팝업 없이 통과했다. 화면에 동적으로 넣은 `input`·`textarea`도 감시 대상에 등록됐다.

## 남은 일

- Claude는 로그인 세션이 없어 로그인 화면의 이메일 입력만 확인했다. 로그인 후 대화 화면은 Gemini와 같은 `contenteditable` 경로지만 실측하지 못했다.
- form 밖 `input`·`textarea`는 Enter를 가로채지 않으므로, 그런 입력란에서 Enter로 전송되는 사이트가 생기면 전송 컨트롤 판별로 보완해야 한다.

## 상태

커밋·푸시 없이 `feature/editor-auto-discovery` 브랜치의 작업 트리에 있다.
