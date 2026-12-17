# 10. 클라이언트 프로그램 명세

> 인공지능 모델의 학습·변환·추론 내부를 제외한 크롬 확장 클라이언트의 기능·구조·인터페이스·제약을 정리한 보고용 명세다.
> 근거 문서는 `01`~`09`, `site-survey.md`, `work-log/`와 `extension/` 소스·테스트·설정이며, 상세 규칙이 충돌하면 해당 정본 문서와 코드를 따른다.

**목차**

1. 개요
2. 시스템 구성
3. 기능 명세
4. 인터페이스 명세
5. 실패 정책
6. 데이터 처리와 보안
7. 검증 체계
- 부록 A. 시행착오와 해결 전략
- 부록 B. 알려진 한계

---

## 1. 개요

### 1.1 목적

웹페이지의 텍스트 입력과 첨부 파일에서 개인정보로 판단되는 구간을 **브라우저 안에서** 탐지한다. 사용자가 원문 유지·마스킹·일반화 중 하나를 선택하거나, 전송 직전에 설정된 기본 방식으로 자동 처리하게 한다.

입력 원문과 탐지된 값은 저장하거나 외부로 전송하지 않는다.

### 1.2 범위

**포함**

- 최상위 문서·모든 iframe·열린 shadow root의 입력 요소 탐색과 감시
- L1 규칙 탐지 8종, 규칙 기반 L2 탐지 6종(이름·주소·회사·학교·송장·생년월일), 로컬 NER L2 보완, 판정·병합
- 입력 중 인라인 UI(강조, 배지, 메뉴, 알림)와 선택 적용
- 전송 가로채기와 자동 치환, 실패 정책
- 첨부 텍스트·PDF의 로컬 텍스트 검사
- 팝업·설정 페이지·단축키·보호 통계
- 로컬 NER 모델을 호출하는 클라이언트 경계와 실패 시 동작

**제외**

- NER 모델의 학습 데이터·학습 절차·변환·정확도 평가(`model-plan.md`, `training-01`~`05`)
- ONNX Runtime·Transformers.js 내부 동작과 모델 파일 자체
- 구현되지 않은 기능: L3 조합 위험 점수, 이미지 OCR, Office 문서 파싱, 내 정보 금고, 자동 저장형 치환 사전, 도메인 차단 목록

### 1.3 실행 환경

- Chrome Manifest V3 확장
- WXT + TypeScript + React(팝업·설정) + Tailwind CSS, 테스트는 Vitest
- 설치 없이 `pnpm test`로 브라우저 API 없이 엔진·파일 모듈을 검증한다.
- 확장 패키지에 로컬 모델·ONNX Runtime WASM·PDF.js worker를 동봉한다. 외부 서버·CDN·원격 모델은 사용하지 않는다.

---

## 2. 시스템 구성

### 2.1 실행 컴포넌트

| 컴포넌트 | 위치 | 책임 |
| --- | --- | --- |
| Content script | `extension/entrypoints/content/` | 입력 요소 탐색·감시, 동기 탐지, NER 요청·병합, 인라인 UI·강조, 전송 가로채기·자동 치환, 파일 첨부 감시 |
| Background | `extension/entrypoints/background.ts` | offscreen 문서 생성·수명 관리(중복 생성 방지), 로컬 요청 중계, 보호 통계 기록, 단축키 명령을 content로 전달 |
| Offscreen 문서 | `extension/entrypoints/offscreen/` | 로컬 NER 추론·워밍업, PDF 텍스트 추출 |
| 팝업 | `extension/entrypoints/popup/` | 보호 ON/OFF, 기간별 처리 통계 표시, 설정 페이지 열기 |
| 설정 페이지 | `extension/entrypoints/options/` | 전체 설정값 편집, 문구 제외 목록, 통계 삭제, 정보 표시 |
| 로컬 저장소 | `browser.storage.local` | 설정, 제외 문구, 보호 통계 |

### 2.2 모듈 구조

| 모듈 | 위치 | 책임 | 브라우저 API 의존 |
| --- | --- | --- | --- |
| 탐지 엔진 | `src/engine/` | 문장 분리, 정규화, L1 8종, 규칙 L2 6종, 병합, 판정, 마스킹·일반화 규칙, 자동 처리 계획 | 없음 |
| 편집 계획 | `src/engine/transform.ts`, `automatic.ts` | `renderPlan()`, `diffEdits()`, `mapRange()`, `planTransitionEdits()`, `buildAutomaticPlan()` | 없음 |
| 파일 검사 | `src/files/` | 종류·인코딩 판별, 텍스트 검사, 결과 이벤트 | 없음 (`pdf.ts` 제외) |
| 어댑터 | `src/adapters/` | 입력 요소 탐색, 편집기 읽기·쓰기, 전송 컨트롤 판별, 가시 경계 계산 | DOM |
| 공통 | `src/shared/` | 타입, 메시지 형식, 설정 저장·마이그레이션, 도메인 규칙, 통계 정규화 | storage |
| 공용 UI | `src/ui/` | 스위치·선택 컴포넌트, 설정 훅, 스타일 | React |

### 2.3 권한과 보안 정책

| 항목 | 값 | 용도 |
| --- | --- | --- |
| 권한 | `storage`, `offscreen` | 설정·통계 저장, 로컬 모델·PDF 실행 문서 |
| 호스트 권한 | `*://*/*` | 모든 웹페이지의 입력·첨부 검사 |
| 콘텐츠 스크립트 | `matches: *://*/*`, `allFrames: true`, `runAt: document_idle` | 최상위 문서와 모든 iframe |
| CSP | `script-src 'self' 'wasm-unsafe-eval'; object-src 'self'` | 로컬 WASM 실행에 필요한 최소 허용 |
| 파일 접근 | 추가 권한 없음 | 사용자가 선택·드롭·붙여넣은 `File`만 메모리에서 읽음 |
| 외부 코드 | 없음 | CDN 코드를 사용하지 않고 확장에 포함한 로컬 파일만 사용 |

---

## 3. 기능 명세

### 3.1 입력 요소 탐색과 감시

#### 탐색 대상

- 사이트별 입력창 셀렉터를 두지 않는다. DOM 구조만으로 판별한다.
- 입력 대상
  - `textarea`
  - 글자를 받는 `input`(`text`, `search`, `email`, `tel`, `url`, `password`, `number`)
  - 명시적 `contenteditable` 호스트
- 화면에 보이고 `disabled`·`readonly`가 아니어야 한다.
- 중첩 `contenteditable` 자식은 부모로 합친다.
- 최상위 문서 외에 모든 iframe과 열린 shadow root를 순회한다. 닫힌 shadow root는 페이지 밖에서 접근할 수 없어 제외한다.

#### 감시와 상태

- 최초 로드 시 스캔하고, 다음에서 다시 찾는다.
  - `MutationObserver`: 자식 및 `contenteditable`·`disabled`·`readonly`·`hidden` 속성 변화, 150ms 묶음
  - `focusin`: `composedPath` 사용
- 발견한 열린 shadow root도 관찰 대상에 등록한다.
- 입력 요소마다 별도 `DocumentState`를 둔다. 상태는 메모리에만 존재하고 탭이 닫히면 사라진다.

### 3.2 탐지 파이프라인

1. **문장 분리**: 입력 텍스트를 줄바꿈·문장부호 기준으로 문장 단위로 나눈다. `.` `!` `?` 뒤에 공백이나 문자열 끝이 올 때만 분리해 이메일·점 구분 전화번호를 깨지 않는다.
2. **정규화**: 전각 ASCII를 반각으로 바꾸되 문자 길이(오프셋)를 유지한다.
3. **규칙 탐지**: L1 규칙 8종과 규칙 기반 L2 6종을 동기 실행한다.
4. **NER 요청**: 규칙 캐시와 진행 중 요청에 모두 없는 문장만 로컬 NER에 비동기로 요청한다.
   - offscreen은 요청 문장을 문장별로 따로 추론해 배치 구성·패딩에 따른 점수 차이를 없앤다.
   - 응답 엔티티는 문장 인덱스와 구간 범위를 검증한 뒤 기존 탐지 형식으로 합친다.
   - 토큰 점수는 산술 평균이 아니라 구간 내 최댓값을 쓰며, 탐지에 `source: 'ner'`를 남긴다.
5. **병합**: `filterAndMerge()`로 활성 유형·제외 문구·세션 무시를 적용하고 겹침을 정리한다. 우선순위는 L1 → 점수 → 긴 구간 순이다.
6. **판정**: `judge(alertLevel)`로 표시·처리 대상(`protect`/`review`)과 무시(`ignore`)를 나눈다.
   - NER 탐지는 모델의 argmax 판정을 보존하도록 점수로 다시 걸러내지 않고 모두 표시한다.
   - 알림 강도와 무관하게 표시한다(`보통`에서 0.8 미만은 `review`, 그 외는 `protect`).
7. **캐시 저장**: 문장별 규칙 캐시와 NER 원본 캐시에 저장하고 전체 문서 오프셋으로 변환한다.

#### 탐지 범위

- **규칙 L2**
  - 이름 표현 문맥·인물 필드(`이름:`, `배우자:` 등)
  - 조직 필드(`회사명:`, `학교:` 등)
  - 학교 종류 접미사(`초등학교`·`중학교`·`고등학교`·`대학교`·`대학`·`초교`·`고교`)가 붙은 학교명(`국립`·`사립` 같은 일반 수식어는 제외)
  - 주소 문맥의 도로명 주소
  - 생일·출생 문맥의 유효 날짜
  - 송장·배송 문맥의 번호
- **NER**: 자유 문장의 `NAME`, `ADDRESS`, `SCHOOL`, `COMPANY`, `BIRTH`를 보완한다. 클라이언트는 `INVOICE` 라벨도 수용하지만 현재 번들 모델에는 이 라벨이 없어 송장번호는 규칙 L2가 탐지한다. 모델 평가는 argmax 라벨만 사용하므로, 클라이언트의 점수 집계도 평균으로 다토큰 이름을 희석하지 않는다.
- **L1**: 상세와 오탐 억제 규칙은 `04-client-implementation.md` §5의 단일 표를 따른다.

### 3.3 입력 감시와 분석 시점

#### 워밍업

- 입력 요소에 처음 `focus`가 오면 `NER_WARMUP`을 한 번 보내 로컬 NER 로드를 시작한다. 워밍업 실패는 무시한다.

#### IME 조합과 사용자 입력

- 한글 IME 조합 중(`compositionstart`~`compositionend`)에는 분석과 전송 가로채기를 하지 않는다. 조합 시작 시 진행 중인 전환이 있으면 중단하고 `draft`를 버린다.
- 조합이 끝나거나 신뢰된 사용자 입력(`isTrusted`)이 오면 기본 400ms(`idleDelayMs`) 뒤 분석한다. 추가 입력이 오면 타이머를 다시 시작한다.
- 신뢰된 입력이 전환 중이면 전환을 중단하고 `draft`를 버린다.
- 확장이 직접 일으킨 입력(`isExtensionEditorWrite`)과 쓰기 진행 중(`pendingWrites > 0`)의 비신뢰 입력은 무시한다. 쓰기 중에는 동기 분석(`analyzeSync`)도 건너뛴다.
- 입력·조합 종료·붙여넣기 시 현재 편집기 텍스트가 `draft.renderedText`와 다르면 `draft`를 버린다.

#### 붙여넣기

- `clipboardData`를 직접 읽지 않는다. `paste` 이후 0ms 타이머에서 편집기가 연결되어 있으면, 진행 중 전환을 중단하고 편집기에 반영된 텍스트를 검사한다.

#### 분석과 NER 응답

- `analyzeSync()`는 변경 문장만 규칙 탐지하고 이미 받은 `nerCache`와 합친다.
- `analyze()`는 `nerCache`와 진행 중 요청(`nerPending`)에 모두 없는 문장만 NER에 요청한다.
- NER 요청은 `reqId`·`docId`·`version`으로 식별한다.
  - 응답은 세 값과 현재 문서 `version`이 모두 일치할 때만 반영한다.
  - 문장 인덱스와 엔티티 구간 범위를 검증한 뒤 `nerCache`에 저장하고 `filterAndMerge()`로 다시 합친다.
- NER 오류·중단은 삼키고 규칙 탐지로 계속한다.

#### 보호 해제·설정 변경

- 보호가 꺼져 있거나 현재 호스트가 도메인 허용 목록에 있으면 `version`을 올려 진행 중 요청을 무효화하고 `pendingL2`, 문장 캐시, 탐지를 비운다.
- 제외 문구(`exceptions`)가 바뀌면 `getExceptions()`로 다시 읽어 각 편집기 상태에 적용하고 `cache`와 `draft`를 비우며, 보호 중이면 전체를 다시 분석한다.
- 그 밖의 설정 변경은 다음과 같이 처리한다.

| 변경된 설정 | 동작 |
| --- | --- |
| `enabled`, `enabledTypes`, `alertLevel`, `domainAllowlist` 중 하나라도 | `cache`와 `draft`를 비우고 보호 중이면 전체를 다시 분석 |
| `theme`, `fileScanEnabled`, `defaultAction`, `idleDelayMs`, `statsPeriod`만 | 상태·테마만 갱신하고 캐시 유지 |

- 보호를 끄면 탐지를 비우고 강조를 지운다.
- 설정 변경 시에도 NER 원본 캐시(`nerCache`)는 유지해 새 조건으로 다시 합친다.

### 3.4 선택과 치환

#### 결정과 렌더

- 사용자가 내린 결정은 `keep`·`mask`·`generalize`이며, 사용자가 직접 친 **기준 텍스트**와 항목별 결정 맵을 메모리에 유지한다.
- 결과는 항상 순수 함수 `renderPlan(baseText, detections, decisions)`으로 기준 텍스트에서 다시 계산한다.
- 원문 복원은 모든 항목을 `keep`로 바꾼 것이다.
- `applyChoices()`는 `renderPlan()` 호출 래퍼다.
- `renderPlan()`은 탐지를 시작 좌표 순으로 처리하며, 다음 항목은 건너뛴다.
  - 범위를 벗어나거나 비어 있는 구간
  - 앞 항목과 겹치는 구간
  - 결과가 원문과 같은 항목
- `replacementFor()`의 반환값
  - `keep`이면 null
  - `mask`이거나 일반화 미지원이면 `mask()`
  - 그 외에는 `generalize() ?? mask()`

#### 마스킹 규칙

| 유형 | 마스킹 방식 |
| --- | --- |
| 전화번호 | 앞 2~3자리와 구분자를 남기고 가운데·끝을 `****`로 가림 |
| 주민등록번호 | 앞 6자리와 구분자를 남기고 뒤 7자리를 `*******`로 가림 |
| 카드·계좌·여권·송장 | 마지막 4자리를 제외한 숫자를 `*`로 바꿈 |
| 이메일 | 아이디 첫 문자만 남겨 `첫문자***@도메인`으로 바꿈 |
| 차량번호 | 끝 4자리 숫자를 `****`로 바꿈 |
| API 키 | 알려진 접두사만 남겨 `접두사****`로 바꿈 |
| 이름 | 첫 비공백 문자만 남기고 나머지 문자를 `*`로 바꾸며 공백은 유지 |
| 생년월일 | 숫자만 `*`로 바꿈 |
| 주소·회사·학교 | 공백을 포함한 전체 구간을 `*`로 바꿈 |

#### 일반화 규칙

일반화는 `supportsGeneralization(d)`가 참인 경우, 즉 `d.level === 'L2'`이고 `generalize(d)`가 null이 아닐 때만 지원한다. L1 형식 탐지와 송장번호는 마스킹만 지원한다. 송장번호는 일반화를 선택해도 마스킹 결과를 쓴다.

| L2 유형 | 일반화 결과 |
| --- | --- |
| 이름 | `maskName`(첫 비공백 문자 유지, 나머지 `*`, 공백 유지) |
| 회사 | `회사` |
| 학교 | `학교` |
| 주소 | `주소` |
| 생년월일 | 숫자→`*` |

#### 메뉴에서의 일반화 처리

- 코너 메뉴의 일괄 일반화는 지원하지 않는 유형을 마스킹으로 대체한다(`effectiveChoice`). 다만 모든 보이는 항목을 대상으로 한 선택이면, 배지의 일괄 선택 의도(`batchChoice`)는 요청한 `generalize`를 유지한다.
- 개별 항목 메뉴는 지원하지 않는 일반화 선택지를 아예 표시하지 않는다.

#### 좌표와 편집 범위 계산

- `diffEdits(before, after)`
  - Myers diff로 바뀐 구간을 만들되 탐색 거리 상한을 512로 제한한다.
  - 문자열이 크게 달라 상한을 넘으면 빈 배열을 돌려준다.
  - 화면 애니메이션 전용이며 실제 쓰기 범위로 쓰지 않는다.
- `mapRange(start, end, edits)`
  - 기준 텍스트 좌표를 렌더 텍스트 좌표로 옮긴다.
  - 겹침은 기준 좌표끼리 판단하고 결과 구간만 렌더 좌표로 변환한다.
- `planTransitionEdits(baseText, sourceText, targetText, sourcePlan, targetPlan)`
  - 두 계획을 각각 렌더한 결과가 각 텍스트와 일치하는지, 편집 범위가 정수·오름차순·비겹침·범위 내인지 확인한다.
  - 기준 구간별 이전·이후가 다른 부분만 쓰기 범위로 만든다.
  - 최종 적용 결과가 `targetText`와 다르면 null을 반환한다.
- 사용자가 직접 입력하면 기준 텍스트와 결정을 버린다.
- 분석 대기 중 입력한 글자를 잃지 않도록 적용 직전에 편집기 현재 텍스트를 다시 읽는다.

### 3.5 편집기 쓰기 트랜잭션

#### 기본 원칙

- 원문 전체 선택·전체 재붙여넣기를 하지 않는다. 탐지 구간별 범위만 교체한다.
- 앞선 편집의 길이 차이를 뒤 오프셋에 누적 보정한다.
- `planTransitionEdits()`가 실제 쓰기 범위를 만들고, 문자 단위 `diffEdits()`는 화면 애니메이션 전용으로 분리한다.

#### 쓰기 전 검증

- `validEdits()`로 다음을 확인한다.
  - 편집 범위가 정수·오름차순·비겹침·비어 있지 않은 구간·범위 내인지
  - 적용 결과가 목표 텍스트와 같은지
- 텍스트 비교는 `canonical()`로 `\r\n`·`\r`을 `\n`으로, 줄바꿈 없는 공백류(NBSP 등)를 일반 공백으로 맞춘 뒤 한다.

#### `writeEditorPlan()`의 사전 판정

| 상황 | 결과 |
| --- | --- |
| 요소가 문서에 연결되지 않음 | `editor-unavailable` |
| 쓰기 불가 상태 | `interrupted-by-input` |
| 현재 값이 이미 목표 텍스트와 같음 | `{ ok: true, appliedCount: 0 }` |
| 편집기가 `contenteditable`도 `input`/`textarea`도 아님 | `editor-unavailable` |

텍스트 컨트롤·`contenteditable` 쓰기는 각각 먼저 `validEdits()` 실패 시 `invalid-plan`, 현재 값이 기준 텍스트와 다르면 `source-diverged`를 반환한다.

#### `textarea`·텍스트 `input` 쓰기

1. `setRangeText()`를 오름차순으로 적용하고 `InputEvent('input')`(inputType `insertReplacementText`)과 `change` 이벤트를 보낸 뒤, 40ms 기다려 실제 값이 목표 텍스트인지 확인한다.
2. 실패하면 프로토타입 `value` setter로 목표 텍스트를 다시 쓰고 `input`·`change` 후 50ms 확인한다.
3. 그래도 실패하면 같은 setter로 원래 값(`before`)을 복원하고 `input` 이벤트를 보낸다. 복원에 성공하면 `editor-rejected`, 실패하면 `partial-write`를 반환한다.

#### `contenteditable` 쓰기

1. 원본 구간 또는 치환 문자열에 `\r`·`\n`이 포함되면 `invalid-plan`이다.
2. `innerText` 오프셋을 텍스트 노드와 같은 매퍼로 DOM Range로 변환한다. 실패하면 `range-unavailable`이다.
3. 선택 영역을 설정한 뒤 `selectionchange` 또는 40ms 확인으로 선택 위치·문자열이 정확한지 본다. 아니면 `selection-not-synced`이다.
4. HTML 이스케이프한 `document.execCommand('insertHTML')`로 삽입하고, 최대 400ms(명령이 실패하면 40ms) 기다려 기대 텍스트를 확인한다.
5. 텍스트가 그대로면 같은 범위를 다시 선택해 `DataTransfer`의 `text/plain`으로 `ClipboardEvent('paste')`를 보내고 최대 400ms 기다린다.
6. 실패하면 이미 적용한 항목을 역순으로, 쓰기 가능한 동안만 복원 시도한다.

복원 결과에 따른 반환값:

- 복원 성공: 원래 실패 사유(항목 사이 텍스트 불일치면 `source-diverged`, 최종 검증 실패면 `editor-rejected`)
- 복원 실패: `partial-write`
- 쓰기 불가: `interrupted-by-input`

#### 동시 쓰기와 사용자 입력

- 같은 편집기에 대한 쓰기는 `queueEditorWrite()`로 직렬화한다.
- 사용자가 쓰기 중 직접 입력하면 `canWrite()`가 거짓이 되어, 사용자 입력을 덮지 않고 중단하며 `interrupted-by-input`을 반환한다.
  - 텍스트 컨트롤: 쓰기 단계마다 확인
  - `contenteditable`: 각 항목 전·선택 후 확인

#### 실패 코드와 안내 문구(`writeFailureMessage()`)

| 코드 | 의미 | 안내 문구 |
| --- | --- | --- |
| `editor-unavailable` | 편집기 연결 해제·쓰기 불가 요소 | 입력창이 바뀌거나 닫혀 처리를 멈췄어요. 입력창을 다시 선택해 주세요. |
| `interrupted-by-input` | 쓰기 중 사용자 입력 또는 쓰기 불가 | 직접 입력한 내용을 우선해 처리를 취소했어요. |
| `source-diverged` | 쓰기 전 현재 텍스트가 기준과 다름 | 처리 중 입력 내용이 달라져 변경하지 않았어요. 현재 내용을 다시 검사해 주세요. |
| `invalid-plan` | 편집 계획 검증 실패·`contenteditable` 줄바꿈 편집 | 바꿀 위치를 안전하게 확인하지 못했어요. 다시 검사한 뒤 시도해 주세요. |
| `range-unavailable` | DOM Range를 찾지 못함 | 편집기에서 바꿀 글자 위치를 찾지 못했어요. 입력창을 다시 선택해 주세요. |
| `selection-unavailable` | 선택 객체를 얻지 못함 | 편집기의 선택 영역을 확인하지 못했어요. 잠시 후 다시 시도해 주세요. |
| `selection-not-synced` | 편집기 선택이 기대 위치·문자열과 다름 | 사이트 편집기가 선택 위치를 반영하지 않았어요. 잠시 후 다시 시도해 주세요. |
| `editor-rejected` | 편집기가 변경을 반영하지 않음(복원 성공 포함) | 사이트 편집기가 변경을 반영하지 않았어요. 입력 내용을 확인한 뒤 다시 시도해 주세요. |
| `partial-write` | 적용분을 안전하게 복원하지 못함 | 일부 변경을 안전하게 되돌리지 못했어요. 입력 내용을 확인하고 직접 정리해 주세요. |

### 3.6 전송 가로채기와 자동 처리

#### 가로채기 조건

- 캡처 단계 `window` 리스너에서 다음을 잡는다.
  - Enter(`keydown`)
  - 전송 버튼 클릭(`click`, `isTrusted`만)
  - form `submit`
- 다음 경우에는 가로채지 않는다.
  - 보호가 꺼져 있거나 도메인 허용 목록에 있음
  - 연결된 편집기 상태가 없거나 편집기가 보이지 않음
- 가로챌 때 `preventDefault()`와 `stopImmediatePropagation()`을 먼저 호출한다.
- 이미 처리 중(`busy`)이면 기본 동작만 막고 새 처리를 시작하지 않는다.

#### Enter와 버튼 판별

- 제외: `Shift+Enter`, 한글 조합 중 Enter
- 여러 줄 `textarea`(`rows > 1`): 일반 Enter는 줄바꿈으로 두고 Ctrl/Meta+Enter는 전송으로 본다.
- 단일 행 입력·`contenteditable`: Enter를 전송으로 본다.
- Enter(`canSendFrom`)는 form 안이거나 `contenteditable` 편집기의 전송 컨트롤이 있을 때만 잡는다.
- 버튼 클릭(`canSubmitFrom`)은 form 밖 `textarea`·`input`도 같은 영역에 전송 컨트롤이 있으면 가로챈다.

#### 전송 컨트롤 찾기(`findSendControl`)

1. form(또는 편집기 하나와 버튼을 가진 가장 가까운 조상) 안의 `button[type="submit"]`·`input[type="submit"]`을 우선하고, 숨겨져 있어도 인정한다.
2. 없으면 같은 영역의 `button`·`[role="button"]`·`input[type="submit"]`·`input[type="button"]` 중 아래 조건을 모두 만족하는 후보에서 **마지막 것**을 고른다.
   - 화면에 보임
   - `aria-haspopup`이 없음
   - 편집기를 포함하지 않음

#### 처리 대상 입력 요소

- **form `submit`**: 포커스된 form 내부의 비어 있지 않은 입력 요소를 우선하고, 없으면 form 안의 첫 비어 있지 않은 입력 요소를 처리한다.
- **클릭**: 포커스된 편집기를 우선한다. 그 외에는 보이는 `canSubmitFrom` 입력 요소 중 클릭한 버튼이 `findSendControl()` 결과와 같은 것을 고른다.

#### 검사와 자동 치환

1. 전송 시 확인 모달을 열지 않는다.
2. `analyze(input, doc, true)`로 현재 규칙 결과를 갱신하고, 아직 끝나지 않은 NER 작업을 최대 1.5초(`L2_WAIT_LIMIT_MS`) 기다린다. `waitForModel()`은 1.5초 타임아웃일 때만 거짓이고, 작업이 성공·거부로 끝나면 참이다.
3. 1.5초를 넘기면 전송을 멈추고 `"정밀 검사가 아직 끝나지 않아 전송을 멈췄어요. 잠시 후 다시 보내 주세요."`를 표시한다.
4. 대기 안에 끝나면 `buildAutomaticPlan(source, doc.detections, settings, alreadyHandled)`으로 전역 기본 처리 방식을 적용한다.
   - `judge()`가 `ignore`인 항목은 제외한다.
   - 기본 처리 방식이 `generalize`여도 일반화 미지원 항목은 `mask`로 바꾼다.
   - `alreadyHandled`는 `draft`가 있고 편집기 텍스트가 `draft.renderedText`와 같을 때만 `draft.decisions`의 항목을 `mapRange()` 좌표로 넘기며, 같은 유형의 겹치는 탐지는 건너뛴다.
5. 치환 계획이 바뀐 내용을 만들지 않거나(`plan.text === source`) `planTransitionEdits()`가 null이면 전송을 멈추고 `'감지된 내용을 안전하게 바꾸지 못해 전송을 멈췄어요. 입력 내용을 확인해 주세요.'`를 표시한다.
6. 쓰기 전 `doc.draft`를 버리고, 캡처 단계 `input` 리스너로 신뢰된 비확장 입력이 들어오는지 감시한다.
7. `queueEditorWrite()` 안에서 `writeEditorText()`로 계획을 적용한다.
   - 실패 원인이 사용자 입력 중단이면 `'직접 입력한 내용을 우선해 전송을 멈췄어요.'`, 그 외에는 `writeFailureMessage(reason)`을 표시하고 전송하지 않는다.
   - 성공하면 `analyzeSync()`로 재검사한다.

검사·처리 중 예외는 catch해 원래 전송을 이어 간다(**fail-open**). 실제 검증된 쓰기 실패는 위에서 별도로 전송을 멈춘다.

#### 원래 전송 재개

- `finish()`가 `resuming` 플래그를 세우고 동기 `resume()`을 호출한 뒤 0ms 타이머에서 해제한다. 재개로 발생하는 동기 이벤트를 다시 가로채지 않는다.

| 재개 유형 | 방법 |
| --- | --- |
| Enter(`triggerSend`) | 전송 컨트롤이 보이면 클릭. 아니면 form이 있을 때 `form.requestSubmit(control)` 또는 `form.submit()` (컨트롤이 보이지 않는 버튼이면 마지막에 `control.click()`) |
| form `submit` | `form.requestSubmit()`(인자 없음) 또는 `form.submit()` |
| 클릭 | 클릭한 버튼의 `.click()` 호출 |

#### 통계 기록

- 보호 통계는 실제로 전송을 재개할 때만(`statsPeriod !== 'off'`이고 기록할 항목이 있을 때) 기록한다.
- 처리 시작 시점에 편집기 텍스트가 `draft.renderedText`와 같으면 `draft.decisions`의 `mask`·`generalize` 항목을 미리 담아 두고, 이번 자동 처리 항목을 더한다.

### 3.7 인라인 UI와 애니메이션

인라인 UI는 닫힌 shadow root에 그려 사이트 CSS·스크립트와 분리한다. 테마 설정(시스템·라이트·다크)은 팝업·설정 페이지·입력창 UI·강조에 동일하게 적용한다.

#### 강조

- 미처리 구간은 낮은 채도 주홍, 처리 구간은 낮은 채도 초록의 배경과 아래쪽 2px 밑줄을 닫힌 shadow 레이어 사각형으로 그린다.
- 위치 측정
  - `textarea`·`input`: 같은 글꼴·여백의 보이지 않는 복제본으로 줄·글자 사각형을 잰다.
  - `contenteditable`: 쓰기와 같은 `innerText` 오프셋→DOM Range 매퍼를 쓴다.
- 줄이 바뀌면 줄마다 사각형을 만들고, 입력 요소 경계와 스크롤 조상·뷰포트의 교집합 안으로 클립한다.
- 색상은 `background-color`와 `box-shadow`를 0.28초 `cubic-bezier(.2,.8,.2,1)`로 보간하며, 동작 줄이기 설정에서는 즉시 바꾼다.
- 레이아웃·스크롤 변화 시 위치를 다시 잰다.

#### 배지

- **위치**
  - 입력 필드(`composerRoot`)의 가시 경계 위쪽에서 높이+8px 위치에 두고, 위쪽 여유(8px)가 부족하면 아래쪽에 둔다.
  - 좌우는 화면 안으로 8px 여백을 두고 맞추며, 화면 오른쪽 공간이 부족하면 메뉴를 배지 왼쪽(`menu-left`)으로 펼친다.
- **숨김**: 연결이 끊겼거나 보이지 않거나, `count === 0`이고 변경·작업 중이 아니면 숨긴다.
- **건수**: 아직 마스킹·일반화되지 않았거나 검증된 쓰기가 없는 항목 수를 센다. 처리할 항목이 없고 변경이 검증되면 `✓`를 표시한다.
- **작업 중**: `pendingWrites > 0` 또는 `draft.renderedText !== draft.verifiedText`이면 120ms 뒤 회전 아이콘을 표시하고, 최소 320ms 유지한 뒤 결과 아이콘·건수로 바꾼다.
- **완료 판정**
  - 선택 처리 중에는 `draft` 탐지 스냅샷의 결정과 검증된 편집(`verifiedText === renderedText`일 때의 `verifiedEdits`)으로 남은 건수·완료 강조·배지를 계산한다.
  - 선택 의도만으로 완료 표시하지 않고, writer가 목표 텍스트를 확인한 뒤에만 해당 탐지 편집을 완료로 센다.

#### 코너 메뉴

- 원문·마스킹·일반화 세 버튼을 항상 노출하고, **전체** 처리 메뉴에 현재 선택 상태를 반영한다.
- 선택 알약은 클릭 즉시 이동한다.
- 메뉴는 hover·포커스로 열고 건수 버튼 클릭으로 여닫는다(닫힘은 hover 종료 후 250ms 지연).
- 바깥 포인터다운과 `Escape`는 코너·개별 메뉴를 닫고, 입력 이벤트는 개별 항목 메뉴를 닫는다.
- 코너 메뉴의 일반화는 지원하지 않는 유형을 마스킹으로 적용한다.

#### 개별 항목 메뉴

- 편집기 안 감지 구간을 클릭하면 연다.
- 커서 위치가 탐지 범위(양 끝 포함) 안에 있으면 해당 항목을 찾으며, 초안이 있으면 `mapRange()`로 옮긴 현재 렌더 좌표에서 판정한다.
- 원문·마스킹과, 지원하는 경우에만 일반화 버튼을 표시한다(미지원 일반화는 버튼을 비활성화하지 않고 생략).
- 현재 결정이 선택지에 없으면 `mask`, 그것도 없으면 `keep`을 선택 상태로 보여준다.
- `Alt+↓`는 조합 중이 아니고 커서가 감지 구간 안에 있을 때만 동작하며, `preventDefault()` 후 선택된 버튼(없으면 첫 버튼)으로 포커스를 옮긴다.

#### 잉크 스윕(텍스트 교체 전환)

**방식**

- 편집기 텍스트를 복제하지 않고 **잉크 스윕**으로 표현한다.
  1. 바뀌는 구간의 실제 사각형을 측정해 닫힌 shadow 레이어의 불투명 막대로 덮는다.
  2. 완전히 덮인 뒤 편집기 쓰기를 실행한다.
  3. writer가 결과를 검증하면 막대를 걷어 새 텍스트를 드러낸다.
- 편집기 DOM·서체·줄바꿈·커서·스크롤·글자색·캐럿 색은 건드리지 않는다.

**사각형 측정**

- 강조와 같은 측정 방식을 쓴다.
  - `textarea`·`input`: 보이지 않는 미러로 원본·목표 텍스트의 구간 사각형을 잰다.
  - `contenteditable`: `innerText` 오프셋→DOM Range 매퍼로 잰다.
- 원본과 목표 구간 사각형을 합쳐 줄별 막대로 만들고 가시 경계로 클립하며, 스크롤·리사이즈 시 다시 잰다.
- 구간 계산은 `sweep.ts`의 `applySweepEdits()`·`sweepRanges()`가 맡는다.

**타이밍**

| 단계 | 동작 | 시간 |
| --- | --- | --- |
| 덮기 | 왼쪽에서 오른쪽으로 덮임 | 약 70ms |
| 성공 시 유지 | 검증 색으로 바꿔 머묾 | 약 40ms |
| 성공 시 걷기 | 왼쪽에서 오른쪽으로 걷힘 | 170ms |
| 실패 시 | 투명해짐 | 약 120ms |

- 한 번의 선택에서 바뀌는 모든 구간은 같은 시작 시점과 지속 시간을 쓰며, 항목 수에 따라 지연을 누적하지 않는다.
- 쓰기 완료 시각을 타이머로 앞당기지 않고, 검증 전에는 성공 색이나 완료 표시를 하지 않는다.

**색상**

- 덮개 색은 편집기 뒤의 실제 배경색을 계산해 맞춘다. `backgroundColor`를 편집기부터 조상·Shadow DOM host로 올라가며 모으고, 투명한 층은 건너뛰며 반투명 층은 아래 불투명 층에 합성한다. 그라데이션·배경 이미지가 관련 층에 있거나 불투명한 배경색을 찾지 못하면 테마 기본색(라이트 `#f7f8fa`, 다크 `#17181b`)을 쓴다.
- 검증 색은 라이트·다크 테마별 초록으로 따로 지정한다. 다크 테마에서도 밝은 색 기본 덮개를 쓰지 않는다.

**예외와 중단**

- 전환 편집이 없거나 동작 줄이기 설정이면 스윕 없이 쓰기를 바로 큐에 넣는다.
- 스윕 중 새 선택이 오면 이전 스윕 레이어를 즉시 정리하고 최신 선택만 새로 시작한다.
- 세대 번호와 쓰기 토큰으로 오래된 선택의 완료 콜백을 무시한다.
- 사용자 입력·IME 조합 시작·붙여넣기는 진행 중 스윕을 즉시 제거한다.

#### 알림과 스크롤

- 알림(`showNotice`)은 닫힌 shadow root 안의 비모달 `role="status"` 요소로 표시하고 기본 4000ms 뒤 제거한다.
- 확장은 스크롤 위치를 저장·잠그거나 복원하지 않는다.

### 3.8 파일 첨부 검사

#### 감시

- 모든 프레임의 웹페이지에서 `window` 캡처로 `change`·`input`·`drop`·`paste`를 관찰한다.
  - `change`·`input`: 이벤트 대상이나 `composedPath()`에 `input[type=file]`이 있을 때만 읽는다.
  - `drop`·`paste`: 대상과 무관하게 `dataTransfer`·`clipboardData`의 파일을 읽는다.
- `preventDefault`·`stopPropagation`을 하지 않아 업로드 흐름을 바꾸지 않는다.
- 중복 방지: 같은 이벤트 안에서는 `name\0size\0lastModified`로, 이벤트 사이에서는 `WeakSet<File>`로 막는다.
- 검사는 큐로 직렬 실행한다.
- 다음 경우에는 검사하지 않는다.
  - 보호가 꺼져 있음
  - 파일 검사 설정(`fileScanEnabled`)이 꺼져 있음
  - 현재 호스트가 도메인 허용 목록에 있음

#### 종류 판별(`kindFromFile`)

| 종류 | 확장자 | MIME |
| --- | --- | --- |
| PDF | `.pdf` | `application/pdf` |
| 텍스트 | `.md`·`.markdown`·`.txt`·`.text`·`.csv`·`.tsv`·`.json`·`.jsonl` | `text/*`·`application/json`·`application/x-ndjson`·`application/csv` |

- 읽기 전에 파일 앞 5바이트의 PDF 시그니처(`%PDF-`)를 확인해 PDF로 덮어쓴다.
- 그 외는 `unsupported-type`으로 건너뛴다.

#### 상한

| 대상 | 상한 | 초과 시 |
| --- | --- | --- |
| 텍스트 파일 | `MAX_READ_BYTES = 2MB` | 앞부분만 읽어 `partialTail` 디코딩하고 `truncated`로 표시 |
| PDF | `MAX_PDF_BYTES = 12MB` | `too-large`로 건너뜀 (크기가 0이면 `empty`로 건너뜀) |
| 탐지 텍스트 | `MAX_TEXT_CHARS = 500,000`자 | 잘라냄 |

#### 디코딩

- BOM으로 UTF-8·UTF-16LE·UTF-16BE를 판별하고, BOM 없는 UTF-16은 지원하지 않는다.
- 제어 문자 비율 등으로 바이너리를 거른다.
- UTF-8 실패 시 CP949(EUC-KR)로 시도하되, 대체 문자(`U+FFFD`)가 과다하면 바이너리로 본다.
- 디코딩 결과가 null이면 `binary`, 빈 문자열·공백뿐이면 `empty`다.

#### PDF 추출

1. `isPdfBytes()`를 다시 확인한다.
2. `PDF_TEXT_REQUEST`로 offscreen 문서에 `bytes.slice().buffer`를 보낸다.
3. 내장 PDF.js가 페이지별 선택 가능한 텍스트를 추출한다(누적 500,000자 도달 시 이후 페이지 중단).
4. 응답이 없거나 `reqId` 불일치·문자열이 아니면 `read-failed`(상태 `error`)로 처리한다.

#### 탐지와 결과

- 예외 문구 목록 읽기가 실패하면 빈 목록으로 계속한다.
- 탐지는 문서 전체에 한 번 `detectSync()`(L1·규칙 L2, NER 미사용)를 적용하고 `judge()`로 판정해 `visible` 건수와 유형별 개수를 센다. `nerApplied: false`를 남긴다.
- 건너뛰기 사유: `unsupported-type`, `empty`, `too-large`, `binary`, `read-failed`, `scan-failed`
- 결과 상태: `scanned`·`skipped`·`error`. 읽기 실패(`read-failed`)와 검사 실패(`scan-failed`)는 `status: 'error'`로 발행한다.
- 결과의 `truncated`는 `(kind !== 'pdf' && file.size > MAX_READ_BYTES) || result.truncated`다.
- 결과 객체는 `fileName`과 `detections`를 메모리 내부 이벤트로만 전달하며 저장·로깅하지 않는다.

#### 화면 안내

화면에는 보이는 건수(`counts.visible`)만 알린다.

| 상황 | 안내 문구 | 표시 시간 |
| --- | --- | --- |
| 검사 완료·1건 이상 | `첨부한 파일에서 개인 정보 ${n}건을 찾았어요. 업로드 전에 확인해 주세요.` | 6000ms |
| 검사 완료·0건 | `첨부한 파일에서 표시할 개인 정보가 발견되지 않았어요.` | 6000ms |
| PDF 선택 텍스트 없음 | `PDF에서 선택할 수 있는 텍스트를 찾지 못했어요. 스캔 이미지 OCR은 지원하지 않아요.` | 5500ms |
| PDF 12MB 초과 | `PDF가 너무 커서 검사하지 않았어요. 최대 12MB까지 검사할 수 있어요.` | 5000ms |
| 읽기·검사 오류 | `파일을 읽거나 검사하지 못했어요. 파일은 그대로 첨부됩니다.` | 5000ms |

- 지원하지 않는 종류·바이너리·빈 텍스트 파일은 안내 없이 건너뛴다.
- 검사 실패도 업로드를 막지 않는다.
- 파일 검사 결과는 팝업 건수와 보호 통계에 포함하지 않는다.
- 개발 모드(`serve`) 로그는 검사 완료 시 보이는 건수·유형별 건수·경과 시간, 건너뜀·오류 시 사유만 남기고 파일 이름과 내용은 남기지 않는다.

### 3.9 팝업과 설정 페이지

#### 팝업

- 보호 ON/OFF
- 보관 기간별 처리 통계(기록 꺼짐이면 `통계 기록 꺼짐`)
- 설정 페이지 열기(`browser.runtime.openOptionsPage()`)

#### 설정 페이지

`일반`·`사이트`·`탐지`·`정보` 4개 탭이다.

| 탭 | 항목 |
| --- | --- |
| 일반 | 보호, 테마, 기록 저장 기간·통계 요약·기록 모두 삭제, 단축키 바꾸기 |
| 사이트 | 도메인 허용 목록, 제외 문구 목록 |
| 탐지 | 알림 강도, 기본 처리, 탐지 종류 14종(샘플 문장 미리보기 포함), 파일 검사 |
| 정보 | 기기 내 처리 안내와 버전(`v1.0.0`) 표시 |

- 설정 저장은 `browser.storage.local`만 사용한다.
- 콘텐츠 스크립트는 `storage.onChanged`로 새로고침 없이 반영한다.
- 저장 실패 시 `✓ 저장됨` 표시를 띄우지 않고 오류를 보여준다.

#### 도메인 허용 목록(`normalizeDomain`)

- 입력 처리
  1. trim·소문자화한다.
  2. URL 형식이면 `new URL().hostname`을 추출한다.
  3. 앞 `*.`와 끝 `.`을 제거한다.
  4. 추출 후 `/`나 `:`가 남으면 거부하고, 호스트명 형식(최대 253자)만 저장한다.
- 현재 호스트 판정은 `allowlist.includes(hostname.toLowerCase())`의 정확 일치이며, 하위 도메인을 자동 포함하지 않는다.
- 허용된 호스트에서는 입력 검사·전송 가로채기·파일 검사를 모두 건너뛴다.

#### 제외 문구

- 사용자가 직접 입력한 문구만 `exceptions`에 저장한다. 탐지 결과를 자동으로 목록에 넣지 않는다.
- `normalizePhrase()`: NFC 정규화, 앞뒤 공백 제거, 연속 공백 하나, 영문 소문자로 맞춘다.
- `cleanPhrase()`: 2~100자를 요구한다.
- 이미 있는 문구면 기존 목록을 그대로 돌려주고, 최대 200개(`MAX_PHRASES`)까지 저장한다.

#### 단축키

- `Alt+Q` 일괄 마스킹이 기본 제안이고, 원문 복원(`keep`)·일괄 일반화(`generalize`) 명령이 함께 등록된다.
- 사용자가 브라우저 단축키 화면에서 변경할 수 있다.

#### 보호 통계

- **기본값**: `statsPeriod: 'off'`(기록 안 함). 사용자가 7·30·90일 중 보관 기간을 선택해야 기록을 시작한다.
- **기간 변경**: 7·30·90일로 바꾸면 저장된 통계를 새 보관 기간으로 정리(`pruneStats`)하고, `off`로 바꾸면 저장된 통계는 지우지 않고 기록만 멈춘다.
- **저장 내용**: 전송 시 날짜(기기 로컬 기준 `YYYY-MM-DD`)·사이트 호스트명·종류·처리 방식(`mask`/`generalize`/`keep`)별 **개수만** 저장한다.
- **제한**: 한 번의 `STATS_RECORD` 메시지에 담긴 항목은 `sanitizeEntries()`가 형식 검증과 함께 200개(`MAX_ENTRIES_PER_SEND`)로 제한하고, 사이트가 비어 있으면 저장하지 않는다.
- **삭제**: `기록 모두 삭제`는 확인 창 후 `stats` 키만 제거하고 기간 설정은 유지한다.
- 쓰기는 background에서 직렬 처리한다.

---

## 4. 인터페이스 명세

### 4.1 내부 메시지

- 모든 컴포넌트 간 통신은 `browser.runtime` 메시지이며 `target` 필드로 수신자를 구분한다.
- Background는 `target === 'background'`이고 `sender.id === browser.runtime.id`인 메시지만 처리한다.
- Offscreen 문서가 없으면 background가 `url: 'offscreen.html'`, `reasons: ['WORKERS']`로 생성하며, 동시 생성 요청은 하나의 공유 Promise로 합친다.

| kind | 방향 | 페이로드 | 응답·용도 |
| --- | --- | --- | --- |
| `NER_REQUEST` | content → background → offscreen | `reqId`, `docId`, `version`, `sentences` | `NerResponse`(`reqId`, `docId`, `version`, `entities[{ sentence, start, end, type, score }]`). 중계·추론 실패 시 `null` |
| `NER_WARMUP` | content → background → offscreen | 없음 | `{ ready: true \| false }`, 중계 실패 시 `null`. 입력 요소 첫 `focus`마다 한 번 |
| `PDF_TEXT_REQUEST` | content → background → offscreen | `reqId`, `bytes`(`ArrayBuffer`) | `{ reqId, text }`, 중계·추출 실패 시 `null` |
| `STATS_RECORD` | content → background | `entries`(`{ type, action }[]`) | 응답 없음. 사이트는 `sender.tab?.url ?? sender.url`의 hostname에서 얻고, 직렬 큐 안에서 `statsPeriod !== 'off'`를 다시 확인한 뒤 `sanitizeEntries()`·`pruneStats()`로 저장 |
| `APPLY_ALL` | background → content | `choice`(`keep`/`mask`/`generalize`) | `browser.commands.onCommand`가 명령의 탭(없으면 현재 창 활성 탭)에 `tabs.sendMessage`로 전달. content는 같은 선택 처리 경로(`applyAll`)로 적용 |

### 4.2 로컬 저장소

| 키 | 내용 | 쓰기 주체 |
| --- | --- | --- |
| `settings` | 설정 객체(`schemaVersion: 1`) | 팝업·설정 페이지 |
| `exceptions` | 제외 문구 문자열 배열 | 설정 페이지 |
| `stats` | 날짜 → 사이트 → 종류 → 처리 방식별 누적 개수 | background(전송 기록), 설정 페이지(기간 변경 시 정리·모두 삭제) |
| `blockedPhrases` | 구버전 제외 문구 잔재 | `getExceptions()` 호출 시 1회 제거(실패하면 다음 호출에서 재시도) |

`browser.storage.sync`는 사용하지 않는다.

#### 설정 기본값

| 설정 | 기본값 |
| --- | --- |
| `enabled` | `true` |
| 탐지 유형 | 모두 활성 |
| `alertLevel` | `'normal'` |
| `defaultAction` | `'mask'` |
| `domainAllowlist` | `[]` |
| `idleDelayMs` | `400` |
| `statsPeriod` | `'off'` |
| `theme` | `'system'` |
| `fileScanEnabled` | `true` |

#### 저장 함수

- `getSettings()`
  - 기본값과 저장값을 병합한 반환 객체에서 제거된 필드(`domainBlocklist`, `statsEnabled`, `strictMode`, `typeActions`)를 삭제한다.
  - 저장된 `statsPeriod`가 없고 구버전 `statsEnabled`가 있을 때만 `true`는 `statsPeriod: '7'`로, `false`는 `'off'`로 이어받는다.
- `saveSettings(patch)`: 다시 읽은 설정에 patch를 합쳐 `settings` 키로 저장한다.
- `clearStats()`: `stats` 키만 제거한다.
- `getExceptions()`: `blockedPhrases` 잔재를 제거한 뒤 `exceptions` 배열을 반환하고, 없으면 빈 배열을 반환한다.
- `addPhrase()`: `cleanPhrase()` 검증 후 중복이면 기존 목록을 그대로 반환하고, 200개를 넘기면 오류를 던진다.
- `removePhrase()`: 해당 문구만 제거한다.

### 4.3 외부 경계

- 웹페이지 DOM: 입력 요소 읽기·범위 쓰기, 이벤트 감시·가로채기만 수행한다.
- `chrome.runtime`·`chrome.storage`·`chrome.offscreen`·`chrome.commands`: 확장 내부 API만 사용한다.
- 네트워크 요청은 없다.

---

## 5. 실패 정책

| 상황 | 동작 |
| --- | --- |
| 탐지·UI 처리 중 확장 예외 | fail-open. 전송 처리의 예외는 catch해 원래 전송을 그대로 진행 |
| 로컬 NER이 1.5초 안에 끝나지 않음 | 비모달 안내(`정밀 검사가 아직 끝나지 않아 전송을 멈췄어요. 잠시 후 다시 보내 주세요.`) 후 해당 전송 중단. 사용자가 다시 시도 |
| 로컬 NER 로딩·추론 실패, 워밍업 실패, 중계 실패 | `NER_REQUEST`/`NER_WARMUP`은 null·오류를 삼키고 L1·규칙 L2 결과로 계속 동작 |
| 범위 치환이 계획을 만들지 못하거나(`plan.text === source`, `planTransitionEdits()` null) 쓰기 실패 | 전송 중단, 사유 안내. 쓰기 실패 시 이미 적용한 범위를 가능한 한 역순 복구하고 복구 결과에 따라 `editor-rejected`/`partial-write`로 구분 |
| 쓰기 중 사용자 직접 입력 | 사용자 입력을 보존하고 처리 중단. 직접 선택은 `직접 입력한 내용을 우선해 처리를 취소했어요.`, 전송은 `직접 입력한 내용을 우선해 전송을 멈췄어요.` |
| 파일 읽기·검사 실패, PDF 12MB 초과·텍스트 없음 | 해당 파일만 건너뛰고 업로드는 그대로 진행. 사유별 안내 표시(읽기·검사 오류는 오류 안내) |
| 설정 저장 실패 | `✓ 저장됨` 표시를 띄우지 않고 오류를 표시 |

---

## 6. 데이터 처리와 보안

#### 저장

- 저장하는 값은 설정, 사용자가 직접 입력한 제외 문구, 개수 집계 통계뿐이다.
- 입력 원문·탐지된 실제 값·파일 내용은 저장소나 로그·통계에 남기지 않는다.
- `browser.storage.sync`와 네트워크 요청은 사용하지 않는다.

#### 전달

- 다음 데이터는 확장 내부 `browser.runtime` 메시지를 통해 content → background → offscreen 경로에만 전달한다. 브라우저 밖으로 나가거나 `storage`에 저장되지 않는다.
  - 입력 문장: 로컬 NER 추론용(`NER_REQUEST.sentences`)
  - PDF 바이트: 텍스트 추출용(`PDF_TEXT_REQUEST.bytes`)

#### 표시와 로그

- `FileScanResult`의 `fileName`·`detections`는 메모리 내부 이벤트로만 쓰고 화면에는 건수만 표시한다.
- 개발 모드 로그에는 건수·사유·경과 시간만 남기며 파일명·입력·매칭 값을 남기지 않는다.
- 보호 통계에는 날짜·사이트 호스트명·종류·처리 방식별 개수만 저장한다.

#### 격리와 로컬 실행

- 탐지 엔진과 파일 검사 모듈(`src/files/scan.ts`·`decode.ts`·`kinds.ts`)은 DOM·`chrome.*` 없이 순수 TypeScript로 동작한다.
- `src/files/pdf.ts`는 offscreen에서만 실행하며 PDF.js worker 경로를 `browser.runtime.getURL`로 계산한다.
- 콘텐츠 스크립트는 격리 세계에서 실행되며 페이지 스크립트와 직접 객체를 공유하지 않는다. UI 호스트는 닫힌 shadow root를 쓴다.
- 모델·WASM·PDF worker는 확장 패키지 내부 경로에서만 로드한다.
- Offscreen 설정: `allowLocalModels = true`, `allowRemoteModels = false`, `useBrowserCache = false`, `numThreads = 1`, 로컬 WASM 경로

---

## 7. 검증 체계

| 명령 | 확인 내용 |
| --- | --- |
| `pnpm test` | 엔진 규칙, 치환 계획, 저장소 마이그레이션, 상태 계산, 메시지·파일 스캔, 지연 벤치마크 |
| `pnpm compile` | TypeScript 타입 검사 |
| `pnpm build` | Chrome MV3 산출물 생성, 모델·WASM·PDF 자산 포함 확인 |
| `pnpm dev` | 브라우저에서 실제 사이트 수동 확인 |

**검증 기록**

- 작업 기록 `067`: `pnpm test` 22개 파일·196개 테스트 통과, `pnpm compile` 통과, `pnpm build` 산출물 46.33MB(모델·ONNX WASM·PDF worker 포함)를 확인했다.
- `063`·`064`에서도 `pnpm test`·`pnpm compile`·`pnpm build` 통과를 기록했다.
- 동기 탐지·전송 계획 지연 벤치마크(이 개발 기기 기준, NER·UI 렌더 미포함)

| 항목 | p50 | p95 |
| --- | --- | --- |
| 문장당 | 0.043ms | 0.076ms |
| 계획 생성 | 0.253ms | 0.489ms |

**수동 확인 필요**

자동 테스트 값은 모두 가짜 값이다. 실제 웹 앱 편집기(`contenteditable` 프레임워크 상태, undo, 선택·스크롤 동작)와 지원 사이트에서의 체감 지연·네트워크 요청 0건은 브라우저 수동 확인이 필요하다.

---

## 부록 A. 시행착오와 해결 전략

### A.1 입력 탐색과 사이트 호환

| 시도·문제 | 원인 | 해결 | 남긴 전략 |
| --- | --- | --- | --- |
| 사이트별 입력창·전송 버튼 셀렉터 표 | 로그인 전후 화면과 DOM 개편마다 셀렉터가 깨지고, ChatGPT 비로그인 `textarea`가 누락됨 | 구조 기반 입력 요소 탐색으로 전환 | 화면 문구(`aria-label`, `placeholder`)·디자인 class를 쓰지 않고 태그·속성·DOM 관계만 사용 |
| Gemini에서 Enter가 그대로 전송 | 화면 밖 `contenteditable`(`div.ql-clipboard`)까지 세어 전송 영역을 못 찾음 | 보이는 입력 요소만 전송 영역 계산에 포함 | 가시성 검사를 탐색 단계에 포함 |
| form 밖 `input`에서 Enter 가로채기 | 모든 입력 요소를 전송 가능으로 판단 | Enter는 form 안 또는 `contenteditable`만, 클릭은 같은 영역 전송 컨트롤이 있으면 가로채기 | 입력 종류별 전송 트리거를 분리 |
| iframe·shadow DOM·form 밖 `textarea` 누락 | 최상위 문서와 form 안만 감시 | `allFrames`, 열린 shadow root 순회, `composedPath`, `deepActiveElement`, `canSubmitFrom()` 추가 | 닫힌 shadow root는 브라우저 보안 경계상 제외함을 명시 |
| 입력 요소가 여러 개인 form에서 엉뚱한 값 치환 | form 안 첫 입력 요소를 선택 | 포커스된 입력 요소를 우선 | 상태를 편집기 단위로 분리 |

### A.2 선택 적용과 편집기 쓰기

| 시도·문제 | 원인 | 해결 | 남긴 전략 |
| --- | --- | --- | --- |
| ChatGPT에서 마스킹이 `010-34-5`로 깨짐 | `insertText`가 마크다운으로 해석 | 붙여넣기 방식으로 변경하고, 현재는 편집기 종류별 범위 쓰기(`setRangeText`, `contenteditable`의 `execCommand('insertHTML')`→`paste` 폴백)로 적용 | 입력 전체 재작성 금지 |
| 반복 선택에서 결과가 어긋나고 원문 복원 실패 | 되돌리기 저널 방식, 기준 텍스트와 현재 편집기 텍스트 불일치, 편집기 거부 | 기준 텍스트 + 항목별 결정 맵과 순수 `renderPlan()`으로 재설계, 쓰기 전 현재 값 확인·쓰기 후 재읽기 | 상태를 "현재 결과"가 아니라 "기준 + 결정"으로 표현 |
| 쓰기 실패 원인이 구분되지 않고 일부 적용이 남음 | 편집기 종류·단계별 실패를 하나로 처리 | `editor-unavailable`~`partial-write` 9개 실패 코드와 안내 문구를 분리하고 적용분을 역순 복구, 복구 실패는 `partial-write`로 보고 | 실패 원인을 경계별로 구분하고 복구 결과를 숨기지 않음 |
| 분석 대기 400ms 사이에 친 글자가 사라짐 | 마지막 분석 시점 텍스트를 적용 기준으로 사용 | 적용 직전 편집기 현재 텍스트를 다시 읽음 | 기준 텍스트는 항상 편집기에서 재확인 |
| 쓰기 중 직접 입력과 충돌 | 확장 쓰기와 사용자 입력이 같은 편집기를 동시에 수정 | 편집기별 쓰기 큐, 신뢰된 입력 감지 시 중단·전환 취소 | 사용자 입력 우선 |
| 전환 애니메이션 diff가 쓰기 계획을 깨뜨림 | 문자 단위 diff의 0길이 삽입·탐색 상한이 실제 쓰기 범위로 사용됨 | 탐지 편집 계획에서 쓰기 범위를 직접 계산하고 `diffEdits()`는 애니메이션 전용으로 분리 | 표현용 계산과 상태 변경 계산을 분리 |
| 닫힌 shadow root 클릭 시 메뉴가 닫힘 | document의 `pointerdown`이 내부 클릭을 바깥 클릭으로 오판 | `composedPath()`에 host가 있으면 내부 클릭으로 판정, 메뉴 열림 상태를 UI 모듈 단독 소유 | 이벤트 상태 소유자를 하나로 |
| 선택 의도만으로 완료 표시 | UI가 클릭 즉시 완료로 계산 | writer가 실제 편집기 값을 검증한 뒤에만 완료로 계산, 진행 중 작업중 아이콘 표시 | 표시 상태는 검증된 결과와 일치 |

### A.3 탐지 정확도와 좌표

| 시도·문제 | 원인 | 해결 | 남긴 전략 |
| --- | --- | --- | --- |
| 이메일·`010.1234.5678` 미탐지 | 문장 분리가 모든 `.`에서 끊음 | `.` `!` `?` 뒤에 공백 또는 끝이 올 때만 분리 | 형식 탐지 전에 문장 분리 규칙을 점검 |
| 주민번호 오탐·미탐지 | 옛 체크섬을 필수로 하면 2020년 10월 이후 발급 번호를 놓침 | 날짜 유효성으로 거르고 옛 체크섬은 가산점만 부여 | 검증 실패가 곧 거짓은 아님 |
| 일반 숫자 카드번호 오탐 | Luhn만으로 판별 | Luhn 검증, 명시 필드 라벨(`카드번호:`)은 테스트 값도 인정하고 주변 감점 제외 | 명시 라벨 문맥은 별도 규칙 |
| 예시 이메일(`example.com` 등)이 문장 중간에서 누락 | 줄 시작 라벨만 예외 처리 | 주변 문맥의 이메일 키워드로 판정 범위 확장 | 문맥 판정은 위치가 아니라 주변 텍스트 기준 |
| 여러 항목 일반화 시 초록 강조가 앞 문구 전체를 덮음 | 렌더 좌표에 기준 좌표를 섞어 겹침 계산 | 겹침은 기준 좌표끼리, 매칭 구간만 렌더 좌표로 변환 | 좌표계 변환 경계를 명시 |
| 문단 편집기 강조 위치 어긋남 | `innerText`의 문단 줄바꿈과 DOM 텍스트 노드 누적 불일치 | 강조와 `contenteditable` 쓰기가 같은 Range 매퍼 사용 | 읽기·쓰기 좌표 매핑을 공유 |
| 긴 글에서 명시 필드 누락 | 모델이 `이름:`류 필드를 자주 놓침 | 규칙 L2로 필드 값을 먼저 찾고 NER과 병합, 빈 값(`없음` 등) 제외 | 모델 의존 구간을 규칙으로 보강 |

### A.4 애니메이션과 UI

| 시도·문제 | 원인 | 해결 | 남긴 전략 |
| --- | --- | --- | --- |
| 텍스트 복사본 굴림 전환이 줄바꿈·서체·이중 레이아웃을 깨뜨림 | 편집기 전체 텍스트를 평문 복사본으로 다시 만들고 바뀌는 구간을 `inline-block` 롤로 끼워 넣어 레이아웃이 달라졌고, `contenteditable`의 헤딩·문단 스타일이 루트 스타일로 평탄화됨. 쓰기 중 실제 DOM과 복사본의 줄바꿈이 어긋남 | 텍스트 복제를 없애고, 실제 구간 사각형 위에 불투명 잉크 막대를 덮은 채 쓰기·검증한 뒤 막대만 걷는 스윕으로 교체 | 텍스트 자체를 움직이지 말고, 편집기가 소유한 레이아웃은 그대로 둔 채 표현 레이어만 기하학적으로 움직임 |
| 선택할 때마다 전환이 끊기고 이전 애니메이션 완료를 기다림 | 새 선택 시 이전 레이어를 즉시 제거하거나 큐에 적재 | 진행 중 스윕 레이어를 정리하고 최신 선택만 새로 시작, 세대 번호로 오래된 콜백 무시 | 애니메이션은 사용자 입력에 즉시 반응하고 끊겨도 읽을 수 있어야 함 |
| 빠른 마스킹→원문에서 글자가 번쩍임 | 실제 DOM은 먼저 바뀌고 다른 레이어가 이전 텍스트를 계속 표시 | 텍스트 복사본을 없애고 실제 DOM만 보이도록 한 뒤, 덮개가 완성될 때만 쓰기 시작 | 표시 상태와 실제 편집기 상태를 분리하지 않음 |
| 상태 변경 시 배경색이 펼쳐지듯 변함 | 배경 전환을 요소 크기·클립 변화로 처리 | 배경색 자체를 0.28초 곡선 보간하고 전환 중 반전은 현재 색에서 새 목표로 이어 감 | 색 변화는 색 자체를 보간 |
| 탭이 백그라운드면 애니메이션이 멈춰 상태가 남음 | 전환 시작·종료를 `requestAnimationFrame`에만 의존 | double rAF에 48ms 타이머 폴백을 두고, 스윕 시작·정리를 타이머로도 보장 | 보이지 않는 탭에서도 완료 처리가 진행되어야 함 |
| 편집기 스크롤·리사이즈·제거 시 전환 레이어가 어긋남 | 레이어가 편집기 레이아웃 변화를 따라가지 않음 | 가시 경계·스크롤·리사이즈 시 사각형 재측정, 입력창 연결 해제 시 dispose | 레이어를 편집기 가시 경계에 귀속 |
| 개별 항목 메뉴가 배지 메뉴와 달라 보이고 미지원 버튼이 남음 | 별도 버튼 구현과 모든 유형에 일반화 노출 | 공용 세그먼트 컴포넌트·선택 알약 공유, 개별 메뉴는 미지원 일반화 선택지 생략, 코너 메뉴 일괄 일반화는 마스킹 대체 | 같은 선택 UI를 공유하고 불가능한 선택은 숨김 |
| 메뉴 열림 상태가 여러 이벤트에서 충돌 | 각 이벤트가 클래스를 개별 수정 | UI 모듈 단독 소유 | 상태 소유권 분리 |
| 통계가 기본 기록되어 동의 없이 데이터 축적 | 이전 기본값 `7` | 기본 `off`, 기간 선택을 동의로 간주, 전체 삭제 제공 | 최소 수집·명시적 동의·삭제권 |
| 패키지에 model·WASM·PDF 자산 누락 위험 | 모델 파일은 Git 제외 대상 | `pnpm build` 산출물과 manifest를 매 변경마다 확인 | 빌드 산출물 검증을 자동 검증에 포함 |

### A.5 개발 환경과 프로세스

| 문제 | 해결 |
| --- | --- |
| 코드 수정 후에도 열린 탭에서 이전 코드가 동작 | `pnpm dev` 재시작 + 탭 새로고침 |
| Windows에서 `pnpm` 스크립트 실행 정책·Corepack 레지스트리 문제 | `corepack pnpm` 또는 설치된 로컬 바이너리 사용, 스크립트 실행 정책 조정 |
| 반복되는 실제 사이트 테스트마다 로그인 필요 | `web-ext.config.ts`에 고정 프로필과 `keepProfileChanges: true` 설정 |
| 중복·고아 코드가 동작 경로를 흐림 | 참조·실행 경로를 확인한 뒤 제거하고 회귀 테스트로 기대 동작 고정 |

---

## 부록 B. 알려진 한계

- 닫힌 shadow root 내부 입력창·파일 첨부는 페이지 밖에서 접근할 수 없다.
- `showOpenFilePicker` 등 페이지 스크립트가 직접 여는 파일 선택과 브라우저 내부 페이지(`chrome://` 등)의 입력·첨부는 관찰하지 못한다. iframe은 `allFrames: true`로 각 프레임에 같은 감시를 설치한다.
- 전송 버튼을 "같은 영역의 마지막으로 보이는 버튼"으로 고르므로 사이트가 뒤에 다른 버튼을 두면 오탐할 수 있다.
- 파일 검사는 업로드 후 사후 경고이며 유출 방지 가드가 아니다. OCR·Office 문서 파싱·파일 내 NER은 지원하지 않고 텍스트 계열·선택 가능한 PDF 텍스트만 검사한다.
- L3 조합 위험 점수, 내 정보 금고, 치환 사전 자동 학습은 구현되어 있지 않다.
- 실제 웹 앱 편집기 호환성(`contenteditable` 프레임워크 상태, undo, 선택·스크롤 동작)과 NER 포함 체감 지연, 외부 네트워크 요청 0건은 브라우저 수동 확인이 남아 있다.