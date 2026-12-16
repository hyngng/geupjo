# AGENTS.md

이 저장소는 "개인정보 지킴이" 크롬 확장 프로젝트다. 작업을 시작하기 전에 `docs/README.md`를 읽고, 아래 규칙을 지킨다.

## 먼저 읽을 문서

| 알고 싶은 것 | 문서 |
| --- | --- |
| 전체 상태와 할 일 | `docs/01-team-overview.md` |
| git·PR 규칙, 환경 문제 | `docs/02-team-workflow.md` |
| 확장 구성·권한·입력/전송 흐름 | `docs/03-client-architecture.md` |
| 마스킹 입력, 전송 가로채기, L1 규칙 | `docs/04-client-implementation.md` |
| NER 연결, 실행 방법 | `docs/05-client-ner-integration.md` |
| 모델 전달 규칙 | `docs/06-model-handoff.md` |
| 입력 요소·전송 판별 규칙 (**단일 출처**) | `docs/site-survey.md` |
| 모델 계획·학습·변환 기록 | `docs/model-plan.md`, `docs/training-01`~`03` |
| 지난 작업 내역 | `docs/work-log/` (최신 번호부터) |

문서 목록과 읽는 순서는 `docs/README.md`에 있다. 코드와 문서가 어긋나면 코드를 확인하고 문서를 고친다.

## 저장소 구조

- `extension/` — WXT 기반 크롬 확장 (TypeScript, React 팝업, Tailwind, Vitest)
- `model/` — 학습·변환 스크립트와 노트북. 모델 파일·데이터는 git에 올리지 않는다
- `docs/` — 팀 문서 (한국어)

## 명령

```bash
cd extension
pnpm dev        # 개발 모드 (Chrome 실행)
pnpm test       # Vitest
pnpm compile    # tsc --noEmit
```

`pnpm`이 PATH에 없으면 `corepack pnpm ...`으로 실행한다. 패키지는 npm·yarn이 아니라 **pnpm으로만** 설치한다.

## 도메인 주의사항

1. **개인정보는 브라우저 밖으로 나가지 않는다.** 네트워크 전송, 원격 모델 로드, 서버 API를 추가하지 않는다. 모델은 `extension/public/models/` 안의 로컬 파일만 쓴다. 이 주장은 발표에서 DevTools Network 탭으로 검증한다.
2. **필요한 권한만 선언한다.** 범용 동작 요구에 따라 웹페이지 호스트 접근(`*://*/*`)과 `storage`, `offscreen`을 사용한다(`extension/wxt.config.ts`). 호스트 권한은 개인정보를 기기 안에서 검사하는 데 필요하며, 브라우저 내부 페이지에는 콘텐츠 스크립트가 실행되지 않는다. CSP는 `'wasm-unsafe-eval'` 외에 추가하지 않는다. MV3이므로 CDN 코드 실행은 불가능하다.
3. **탐지 엔진은 브라우저 API를 쓰지 않는다.** `extension/src/engine/`은 DOM이나 `chrome.*` 없이 `pnpm test`로 바로 검증돼야 한다.
4. **입력창을 사이트별 셀렉터로 고정하지 않는다.** `extension/src/adapters/editor.ts`가 `textarea`·텍스트 `input`·`contenteditable`을 구조로 찾는다. 판별 규칙을 바꾸면 `docs/site-survey.md`도 함께 고친다. `aria-label`·`placeholder`·디자인 class는 판별에 쓰지 않는다.
5. **마스킹은 검증한 범위만 편집한다.** `extension/src/adapters/editor-write.ts`에서 원문 전체 선택·전체 재붙여넣기를 하지 않는다. 텍스트 컨트롤은 `setRangeText`를 우선하고, `contenteditable`은 DOM Range를 편집기 명령으로 적용한다. 계획·원문 일치·적용 결과를 확인하고 실패는 구분해 보고한다. 실패 복원으로 사용자 입력을 덮지 않는다.
6. **fail-open을 기본으로 한다.** 검사기 자체 오류는 전송을 막지 않는다. 단, 범위 치환이 검증되지 않았거나 로컬 NER 검사가 제한 시간 안에 끝나지 않으면 해당 전송을 멈춰 재시도하게 한다.
7. **한글 IME를 존중한다.** 조합 중(`compositionstart`~`compositionend`)에는 검사하지 않고, 조합 중 Enter도 전송으로 잡지 않는다. Shift+Enter는 줄바꿈이다.
8. **NER은 스위치 뒤에 둔다.** `extension/entrypoints/content/watcher.ts`의 `NER_ENABLED`가 `false`면 L1과 규칙 L2로 처음부터 끝까지 동작해야 한다.
9. **테스트 값은 전부 가짜 값.** 실제 주민번호·전화번호·이름·토큰을 코드·테스트·문서에 쓰지 않는다.

## 설계·리팩토링 원칙

- 문제는 원인이 있는 경계에서 고친다. UI 표시, 재시도, 타이밍 지연으로 잘못된 도메인 결과를 가리는 우회책을 기본 해법으로 삼지 않는다.
- 상태 표시는 사용자 의도만으로 완료 처리하지 않는다. 실제 결과와 검증된 작업 결과가 일치하는지 기준을 정하고, 배지·강조·통계가 같은 사실을 표현하게 한다.
- SOLID는 맥락에 맞게 적용한다. 각 모듈은 한 가지 응집된 책임을 맡고, 경계는 필요한 데이터와 동작만 주고받게 한다. 테스트나 실제 변경 비용을 낮추지 않는 추상화·인터페이스·패턴은 추가하지 않는다.
- 고아·중복·미사용 코드는 참조와 실행 경로를 확인한 뒤 제거한다. 동작을 바꾸는 정리는 회귀 테스트로 기대 동작을 고정한다.
- 리팩토링은 문제를 설명할 수 있고 유지보수 비용을 줄이는 범위로 제한한다. 추측성 범용화, 중복 상태, 의미 없는 호환 래퍼를 만들지 않으며 기존 동작은 검증 없이 넓게 바꾸지 않는다.

## 변경과 PR

- `main`에 직접 push하지 않는다. `feature/*`, `fix/*`, `docs/*` 브랜치에서 작업하고 PR로 합친다. base는 항상 `main`.
- 커밋 메시지는 `[ext]`, `[model]`, `[docs]` 중 하나로 시작한다.
- 모델 파일, `.venv`, `node_modules`, 토큰·API 키는 커밋하지 않는다.
- 같은 파일을 건드리는 PR이 있는지 확인한다(예: `extension/src/engine/transform.ts`).
- 동작이 바뀌면 `pnpm test`를 통과시키고, 영향받는 문서를 함께 고친다.

## 작업 기록

- 코드·문서 작업을 마치면 `docs/work-log/`에 `.md` 파일로 남긴다. 파일명은 `NNN-주제.md`로 번호를 이어 붙인다.
- 한 파일에 작업 단위 하나를 적는다: 무엇을 바꿨는지, 왜 바꿨는지, 건드린 파일, 어떻게 검증했는지(명령과 결과), 남은 일.
- 확정된 규칙·사실은 정본 문서에 두고, 작업 기록에는 요약과 파일명만 적는다. 같은 설명을 두 곳에 복사하지 않는다.
- 새 파일을 만들면 `docs/work-log/README.md` 목록 맨 위에 한 줄 추가한다.
- 커밋하지 않고 끝내도 기록은 남긴다. 다음 사람이 작업 트리에서 무엇이 바뀌었는지 알 수 있어야 한다.

## 문서 작성 규칙

- 기준일·작성자·원문 출처·진행 일지는 쓰지 않는다. 이력은 git, 담당은 이슈가 맡는다. 작업 기록(`docs/work-log/`)도 날짜·작성자를 쓰지 않고 바꾼 내용과 이유만 남긴다.
- 같은 사실은 한 문서에만 쓴다. 다른 문서에는 파일명을 한 번만 적는다.
- "확인 필요"를 남기지 않는다. 확인되지 않았으면 쓰지 않고, 확인했으면 사실로 쓴다.
