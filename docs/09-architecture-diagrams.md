# 09. 아키텍처 다이어그램 모음

보고서 첨부용 다이어그램 모음이다. 코드·문서 기준으로 현재 구현된 구조와 흐름을 그린다. C4 다이어그램은 Mermaid 10 이상에서 렌더링된다.

## 1. 시스템 컨텍스트 (C4 Context)

사용자·웹 서비스·확장의 경계. 확장은 웹 서비스를 대신하지 않고 브라우저 안에서 입력을 관찰하며, 외부 서버가 없다.

```mermaid
C4Context
    title 개인정보 지킴이 — 시스템 컨텍스트

    Person(user, "사용자", "웹 서비스 입력창에 글을 쓰는 사람")
    System(ext, "개인정보 지킴이", "Chrome MV3 확장. 입력 감시, 로컬 탐지, 마스킹·일반화, 첨부 텍스트 검사")
    System_Ext(site, "웹 서비스", "ChatGPT, Gemini, Claude, 커뮤니티, 중고거래 등 텍스트 입력 폼")
    System_Ext(local, "확장 동봉 로컬 자산", "ONNX NER 모델, ONNX Runtime WASM, PDF.js worker")

    Rel(user, site, "입력·전송", "브라우저 UI")
    Rel(user, ext, "보호 ON/OFF, 설정, 단축키", "팝업·설정 페이지")
    Rel(ext, site, "입력 감시, 전송 가로채기, 검증된 범위 치환", "content script isolated world")
    Rel(ext, local, "문장 추론, PDF 텍스트 추출", "offscreen 문서, WASM")

    UpdateLayoutConfig($c4ShapeInRow="2", $c4BoundaryInRow="1")
```

## 2. 컨테이너 구조 (C4 Container)

확장을 구성하는 실행 단위와 저장소, 그리고 로컬 자산의 관계.

```mermaid
C4Container
    title 개인정보 지킴이 — 컨테이너

    Person(user, "사용자", "브라우저 사용자")

    System_Boundary(browser, "Chrome 브라우저") {
        Container_Ext(page, "웹페이지 DOM·사이트 스크립트", "HTML/CSS/JS", "입력 요소와 전송 버튼. 확장은 DOM 이벤트와 값만 다룬다")
        Container(cs, "Content script", "TypeScript, WXT", "입력 감시, 동기 탐지, UI 오버레이, 전송 가로채기, 첨부 파일 감시")
        Container(bg, "Background service worker", "TypeScript", "메시지 중계, offscreen 수명 관리, 보호 통계 저장")
        Container(off, "Offscreen 문서", "Transformers.js, ONNX Runtime Web", "로컬 NER 추론, PDF 텍스트 추출")
        Container(pages, "확장 페이지", "React, Tailwind CSS", "팝업과 설정 화면")
        ContainerDb(store, "chrome.storage.local", "JSON", "설정, 제외 문구, 날짜·사이트·종류별 개수")
    }

    System_Boundary(pkg, "확장 패키지에 동봉된 로컬 자산") {
        Container(assets, "모델·WASM·PDF worker", "ONNX int8, WASM", "빌드 산출물에 포함. 원격 모델·CDN 사용 안 함")
    }

    Rel(user, page, "입력·전송", "웹페이지 UI")
    Rel(user, pages, "보호 설정·통계 확인", "확장 UI")
    Rel(cs, page, "입력 요소 탐색, 범위 쓰기, DOM 이벤트 감시", "같은 탭 isolated world")
    Rel(cs, bg, "NER·PDF 요청, 통계 기록", "browser.runtime 메시지")
    Rel(bg, off, "요청 전달과 응답 중계", "browser.runtime 메시지")
    Rel(off, assets, "로컬 모델·런타임 로드", "chrome-extension://")
    Rel(cs, store, "설정·제외 문구 읽기", "storage.local")
    Rel(pages, store, "설정·통계 읽기와 쓰기", "storage.local")
    Rel(bg, store, "통계 읽기·쓰기, 통계 기간 확인", "storage.local")

    UpdateLayoutConfig($c4ShapeInRow="2", $c4BoundaryInRow="1")
```

## 3. Content script 내부 컴포넌트 (C4 Component)

입력 요소를 찾고, 탐지하고, 편집기 쓰기와 UI를 조율하는 내부 모듈.

```mermaid
C4Component
    title Content script — 컴포넌트

    Container_Ext(dom, "웹페이지 입력창", "DOM", "textarea, text input, contenteditable. iframe과 열린 shadow root 포함")
    Container_Ext(bg, "Background", "Service worker", "NER·PDF 중계와 통계 저장")
    ContainerDb_Ext(store, "storage.local", "JSON", "설정과 제외 문구")

    Container_Boundary(cs, "Content script") {
        Component(entry, "진입점 index.ts", "WXT entrypoint", "프레임별 입력 요소 스캔, MutationObserver, 포커스 추적, 설정 변경 반영")
        Component(adapter, "사이트 어댑터 editor.ts", "TypeScript", "구조 기반 입력 요소 탐색, 전송 컨트롤 판별, 읽기·쓰기 위임")
        Component(watcher, "입력 감시 watcher.ts", "TypeScript", "IME 조합 보호, 400ms 멈춤 후 문장별 분석, 캐시와 버전 관리")
        Component(engine, "탐지 엔진 src/engine", "순수 TypeScript", "정규화, L1 8종, 규칙 L2 6종, 병합, 판정, 치환 계획")
        Component(state, "DocumentState state.ts", "TypeScript", "입력창별 텍스트·탐지·캐시·draft·쓰기 토큰을 메모리에 유지")
        Component(sendHook, "전송 가로채기 sendHook.ts", "TypeScript", "캡처 단계에서 Enter·클릭·submit을 잡아 자동 처리 후 재개")
        Component(writer, "편집기 쓰기 editor-write.ts", "TypeScript", "setRangeText·DOM Range 범위 쓰기, 실제 값 검증, 실패 시 되돌림")
        Component(ui, "인라인 UI ui.ts", "TypeScript, closed Shadow DOM", "배지, 전체·항목 메뉴, 잉크 스윕 전환, 안내 문구")
        Component(highlight, "강조 highlight.ts", "CSS Highlight 오버레이", "미처리·처리 구간의 밑줄과 배경을 입력창 경계 안에 클립")
        Component(fileWatcher, "파일 감시 fileWatcher.ts", "TypeScript", "첨부 텍스트·PDF를 로컬에서 읽어 건수만 안내")
    }

    Rel(entry, adapter, "입력 요소 수집·포커스 추적")
    Rel(entry, watcher, "입력 이벤트 연결과 재분석 요청")
    Rel(watcher, engine, "detectSync, filterAndMerge, judge")
    Rel(watcher, state, "문장 캐시와 버전 갱신")
    Rel(entry, sendHook, "설치")
    Rel(sendHook, watcher, "전송 전 analyze·analyzeSync")
    Rel(sendHook, engine, "buildAutomaticPlan, planTransitionEdits")
    Rel(sendHook, writer, "검증된 범위 치환")
    Rel(sendHook, bg, "NER_REQUEST, STATS_RECORD")
    Rel(entry, ui, "배지·안내 갱신")
    Rel(entry, highlight, "탐지 구간 강조")
    Rel(entry, fileWatcher, "설치")
    Rel(adapter, dom, "요소 탐색·값 읽기·이벤트")
    Rel(writer, dom, "범위 쓰기·결과 재읽기")
    Rel(entry, store, "설정·제외 문구 구독")
```

## 4. 전송 시 동적 흐름 (C4 Dynamic)

전송 이벤트가 들어왔을 때 자동 치환·검증·재개까지의 순서.

```mermaid
C4Dynamic
    title 전송 직전 자동 처리 — 동적 흐름

    Person(user, "사용자", "웹페이지에 입력하는 사람")
    Container_Ext(dom, "웹페이지 입력·전송 UI", "DOM", "입력창과 전송 버튼")
    Component(sendHook, "sendHook", "TypeScript", "전송 이벤트 가로채기와 재개 결정")
    Component(watcher, "watcher", "TypeScript", "캐시 갱신과 L2 대기")
    Component(planner, "engine", "순수 TypeScript", "자동 처리 계획과 편집 범위 계산")
    Component(writer, "writer", "TypeScript", "검증된 범위 쓰기")
    Container(bg, "Background", "Service worker", "메시지 중계")
    Container(off, "Offscreen 문서", "Transformers.js", "로컬 NER")
    ContainerDb(store, "storage.local", "JSON", "보호 통계")

    Rel(user, dom, "Enter·전송 클릭·form submit", "브라우저 UI")
    Rel(dom, sendHook, "1. capture 단계 이벤트, 기본 동작 중단", "DOM 이벤트")
    Rel(sendHook, watcher, "2. analyze(waitL2=true)로 동기 결과 갱신", "함수 호출")
    Rel(watcher, bg, "3. 미검사 문장 NER_REQUEST (reqId, docId, version)", "runtime 메시지")
    Rel(bg, off, "4. 요청 전달, 필요 시 offscreen 문서 생성", "runtime 메시지")
    Rel(off, bg, "5. NER_RESULT 엔티티 구간", "runtime 메시지")
    Rel(bg, watcher, "6. 응답 중계, 최대 1.5초 대기", "runtime 메시지")
    Rel(sendHook, planner, "7. buildAutomaticPlan → renderPlan → planTransitionEdits", "순수 함수")
    Rel(sendHook, writer, "8. writeEditorText로 범위만 쓰고 실제 값 대조", "검증된 쓰기")
    Rel(sendHook, bg, "9. 성공 시 STATS_RECORD, 원래 전송 재개", "runtime 메시지")
    Rel(bg, store, "10. 날짜·사이트·종류·처리 방식 개수만 누적", "storage.local")
```

## 5. 배포 구조 (C4 Deployment)

확장이 실제로 어디에서 실행되고 어떤 자산을 로컬에서 읽는지.

```mermaid
C4Deployment
    title 개인정보 지킴이 — 배포 구조

    Deployment_Node(pc, "사용자 PC", "Windows·macOS, Chrome 최신") {
        Deployment_Node(chrome, "Chrome 브라우저", "Manifest V3") {
            Deployment_Node(tab, "탭 프로세스", "웹페이지 + 격리 세계") {
                Container(page, "페이지 DOM·사이트 스크립트", "HTML/JS", "사이트의 입력·전송 로직")
                Container(cs, "Content script", "content.js (all_frames)", "모든 프레임과 열린 shadow root 감시")
            }
            Deployment_Node(ext, "확장 프로세스", "chrome-extension://") {
                Container(bg, "Service worker", "background.js", "메시지 중계·offscreen 수명")
                Container(off, "Offscreen 문서", "offscreen.html", "NER 추론·PDF 파싱")
                Container(pages, "팝업·설정 페이지", "popup.html, options.html", "React UI")
                ContainerDb(store, "storage.local", "프로필 저장소", "기기 안에만 저장")
                Container(assets, "모델·WASM·PDF worker", "확장 패키지 46.33MB", "model.onnx 14.66MB 포함")
            }
        }
    }

    Rel(cs, page, "DOM 관찰·범위 쓰기", "같은 탭")
    Rel(cs, bg, "runtime 메시지", "확장 내부")
    Rel(bg, off, "runtime 메시지", "확장 내부")
    Rel(off, assets, "chrome-extension:// 로드", "로컬 파일")
    Rel(pages, store, "storage.local", "로컬")
    Rel(bg, store, "storage.local", "로컬")
    Rel(cs, store, "storage.local 읽기", "로컬")
```

## 6. 입력 중 감지와 NER 비동기 흐름 (Sequence)

한글 조합을 존중하면서 동기 탐지와 로컬 NER을 합치는 과정.

```mermaid
sequenceDiagram
    autonumber
    actor U as 사용자
    participant D as 입력창 DOM
    participant C as Content script
    participant W as Watcher·DocumentState
    participant B as Background
    participant O as Offscreen 문서
    participant UI as 배지·강조 UI

    U->>D: compositionstart / input (한글 조합)
    D-->>C: input (isComposing = true)
    Note over C: 조합 중에는 검사와 타이머를 시작하지 않는다
    U->>D: compositionend
    D-->>C: compositionend
    C->>W: schedule()
    W->>W: idleDelayMs(400ms) 대기, 추가 입력 시 재설정
    W->>W: analyzeSync(): 문장 분리, 정규화, L1·규칙 L2
    W->>W: filterAndMerge() → 문장별 cache
    W-->>UI: onChange(input) 밑줄·배지 갱신
    W->>B: NER_REQUEST(reqId, docId, version, 미검사 문장)
    B->>B: ensureOffscreen()
    B->>O: NER_REQUEST 전달
    O->>O: Transformers.js 로컬 모델 추론
    O-->>B: NER_RESULT(entities)
    B-->>W: 응답 중계
    alt reqId·docId·version 불일치 또는 그 사이 입력 변경
        W->>W: 결과 폐기
    else 일치
        W->>W: decodeNerTokens() → 규칙 결과와 filterAndMerge()
        W->>W: nerCache·cache 갱신, pendingL2 해제
        W-->>UI: onChange(input) 최종 밑줄·배지 갱신
    end
```

## 7. 전송 가로채기와 실패 정책 (Sequence)

자동 치환이 성공하면 전송을 재개하고, 쓰기 실패나 L2 시간 초과면 원문 유출을 막기 위해 멈춘다. 확장 자체 예외는 fail-open으로 통과시킨다.

```mermaid
sequenceDiagram
    autonumber
    actor U as 사용자
    participant D as 입력창·전송 버튼
    participant S as sendHook
    participant W as watcher
    participant E as engine·writer
    participant B as Background

    U->>D: Enter / 전송 클릭 / form submit
    D-->>S: capture 이벤트
    S->>S: preventDefault(), stopImmediatePropagation()
    S->>W: analyze(input, doc, waitL2 = true)
    alt NER이 1.5초 안에 끝나지 않음
        S-->>U: 전송 중단 안내
    else 검사 완료
        W-->>S: doc.text와 doc.detections
        S->>E: buildAutomaticPlan() (ignored·이미 처리·명시적 keep 제외)
        alt 처리할 항목 없음 또는 변경 없음
            S->>D: 원래 전송 재개
        else 처리 계획 있음
            S->>E: planTransitionEdits() → writeEditorText()
            E->>D: 검증된 범위만 쓰기 (setRangeText / DOM Range)
            alt 실제 값이 목표 텍스트와 일치
                S->>W: analyzeSync() 재검사
                S->>B: STATS_RECORD(종류·처리 방식만)
                S->>D: 원래 전송 재개
            else 쓰기 실패·사용자 입력 끼어듦
                S-->>U: 실패 사유 안내, 전송 중단
            end
        end
    end
    Note over S: 감지·런타임 예외는 catch 후 원래 전송을 그대로 진행한다 (fail-open)
```

## 8. 탐지 파이프라인 (Flowchart)

비용이 낮은 규칙을 먼저 실행하고, 남은 문장만 로컬 NER로 보낸 뒤 병합한다. 현재 L3 조합 점수 단계는 없다.

```mermaid
flowchart LR
    IN["입력 텍스트"] --> SPLIT["splitSentences<br/>줄바꿈·문장부호 기준 분리"]
    SPLIT --> NORM["normalizeDetectionText<br/>전각 ASCII→반각, 길이 유지"]
    NORM --> L1["L1 8종<br/>전화·주민번호·카드·계좌<br/>이메일·여권·차량·API 키"]
    NORM --> R2["규칙 L2 6종<br/>이름·주소·회사·학교·송장·생년월일"]
    L1 --> MERGE["filterAndMerge<br/>활성 유형·제외 문구·세션 무시<br/>L1 우선 → 점수 → 긴 구간"]
    R2 --> MERGE

    SPLIT -. "캐시에 없는 문장" .-> REQ["NER_REQUEST"]
    REQ --> BG["background 중계"]
    BG --> OFF["offscreen Transformers.js<br/>NAME·ADDRESS·SCHOOL·COMPANY·BIRTH"]
    OFF --> DECODE["decodeNerTokens<br/>WordPiece 토큰→UTF-16 구간"]
    DECODE --> MERGE_NER["filterAndMerge<br/>규칙 결과 + NER 결과"]
    MERGE --> CACHE["문장별 cache<br/>탐지 위치는 문장 기준"]
    MERGE_NER --> CACHE

    CACHE --> JUDGE{"judge(alertLevel)<br/>NER argmax는 점수로 버리지 않음"}
    JUDGE -->|"protect"| PROTECT["protect<br/>밑줄·배지·전송 시 처리"]
    JUDGE -->|"review"| REVIEW["review<br/>표시·처리 대상"]
    JUDGE -->|"ignore (비-NER 저점수·비활성)"| IGNORE["ignore"]
    PROTECT --> COLLECT["collect()<br/>문장 offset을 더해 전체 위치로 변환"]
    REVIEW --> COLLECT
    COLLECT --> UI["밑줄·배지·draft 기준"]
```

## 9. 입력창 상태와 쓰기 수명주기 (State)

`DocumentState`의 draft와 편집기 쓰기가 선택·검증·되돌림에 따라 어떻게 변하는지.

```mermaid
stateDiagram-v2
    [*] --> Idle
    state "입력 대기" as Idle
    state "검사 중 (동기 탐지 + NER 대기)" as Analyzing
    state "탐지 표시 (밑줄·배지)" as Detected
    state "전송 준비" as Sending
    state Draft {
        state "계획됨 (renderPlan)" as Planned
        state "쓰기 중 (writeEditorText)" as Writing
        state "검증됨 (초록 강조)" as Verified
        state "되돌림 (이전 결정 복구)" as RolledBack
        [*] --> Planned
        Planned --> Writing: 항목 선택·일괄 처리·단축키
        Writing --> Verified: 실제 편집기 값 일치
        Writing --> RolledBack: 쓰기 실패·사용자 입력 끼어듦
        Verified --> Planned: 다른 선택 → 기준 텍스트에서 재계산
        RolledBack --> [*]
    }

    Idle --> Analyzing: input·paste (IME 조합 밖)
    Analyzing --> Idle: 400ms 안에 추가 입력
    Analyzing --> Detected: 동기 결과 또는 NER 결과 반영
    Detected --> Draft: 배지 또는 항목 메뉴 선택
    Draft --> Idle: 사용자 직접 입력 → draft 폐기
    Draft --> Sending: Enter·전송 클릭·submit
    Detected --> Sending: 미처리 항목 자동 처리
    Sending --> Idle: 검증된 쓰기 후 전송 재개, draft 해제
    Sending --> Detected: L2 1.5초 초과·쓰기 실패로 전송 중단
    Detected --> Idle: 보호 끔·사이트 허용·입력 삭제
```

## 10. 핵심 도메인 모델 (Class)

탐지 결과, 입력창 상태, 치환 계획, 설정·통계 타입의 관계.

```mermaid
classDiagram
    direction LR

    class DocumentState {
        +string docId
        +number version
        +string text
        +Draft draft
        +number pendingWrites
        +number writeToken
        +object cache
        +object nerCache
        +object nerPending
        +Detection[] detections
        +Settings settings
        +string[] exceptions
        +options() DetectOptions
        +visibleDetections() Detection[]
        +remainingCount() number
        +isBusy() boolean
    }

    class Draft {
        +string baseText
        +Detection[] detections
        +DecisionMap decisions
        +Choice batchChoice
        +string renderedText
        +InlineTransition[] edits
        +string verifiedText
        +InlineTransition[] verifiedEdits
    }

    class Detection {
        +PiiType type
        +Level level
        +number start
        +number end
        +string text
        +number score
        +string reason
    }

    class Settings {
        +number schemaVersion
        +boolean enabled
        +object enabledTypes
        +string alertLevel
        +string defaultAction
        +string[] domainAllowlist
        +number idleDelayMs
        +string statsPeriod
        +string theme
        +boolean fileScanEnabled
    }

    class Choice {
        <<enumeration>>
        keep
        mask
        generalize
    }

    class AutomaticPlan {
        +string text
        +InlineTransition[] edits
        +AutomaticAction[] actions
    }

    class AutomaticAction {
        +Detection detection
        +Choice choice
    }

    class Stats {
        +number schemaVersion
        +object days
    }

    class WriteResult {
        +boolean ok
        +number appliedCount
        +WriteFailure reason
    }

    DocumentState "1" o-- "0..1" Draft : 현재 선택
    DocumentState "1" *-- "*" Detection : detections·cache
    DocumentState --> Settings
    Draft "1" *-- "*" Detection
    Draft ..> Choice : decisions
    AutomaticPlan "1" *-- "*" AutomaticAction
    AutomaticAction --> Detection
    AutomaticAction --> Choice
    Stats ..> PiiType : 종류별 개수
```

## 11. 로컬 저장소 데이터 (ER)

`chrome.storage.local`에 저장되는 세 덩어리. 통계는 개수만 저장하고 원문·탐지 값은 저장하지 않는다.

```mermaid
erDiagram
    SETTINGS {
        number schemaVersion "1"
        boolean enabled "보호 ON/OFF"
        object enabledTypes "PiiType별 boolean"
        string alertLevel "low, normal, high"
        string defaultAction "mask, generalize"
        string domainAllowlist "허용 호스트 배열"
        number idleDelayMs "400"
        string statsPeriod "off, 7, 30, 90"
        string theme "light, dark, system"
        boolean fileScanEnabled "파일 검사"
    }

    EXCEPTION_PHRASE {
        string phrase PK "항상 무시할 문구"
    }

    STATS_DAY {
        string day PK "YYYY-MM-DD"
    }

    STATS_SITE {
        string hostname PK "sender.tab URL의 hostname"
    }

    STATS_COUNT {
        string piiType PK "PiiType"
        string action PK "mask, generalize, keep"
        int count "누적 횟수"
    }

    STATS_DAY ||--o{ STATS_SITE : "days[day]"
    STATS_SITE ||--o{ STATS_COUNT : "host[type][action]"
```

## 12. 첨부 파일 검사 흐름 (Flowchart)

업로드 흐름을 막지 않고 파일 텍스트·선택 가능한 PDF 텍스트만 로컬에서 검사한다.

```mermaid
flowchart LR
    EV["파일 input change·input<br/>drop·paste (capture)"] --> DEDUPE{"WeakSet<File>로<br/>이미 본 파일?"}
    DEDUPE -->|"예"| SKIP["건너뜀"]
    DEDUPE -->|"아니오"| GATE{"보호 ON · 파일 검사 ON<br/>사이트 허용 목록 아님?"}
    GATE -->|"아니오"| SKIP
    GATE -->|"예"| KIND["kindFromFile + PDF 시그니처 확인"]
    KIND --> TYPE{"종류"}
    TYPE -->|"지원 안 함"| SKIP
    TYPE -->|"텍스트 문서"| SIZE{"파일 크기"}
    TYPE -->|"PDF"| PDF_SIZE{"12MB 이하?"}
    PDF_SIZE -->|"아니오"| NOTE_TOO_LARGE["너무 큼 안내"]
    PDF_SIZE -->|"예"| PDF_REQ["PDF_TEXT_REQUEST"]
    PDF_REQ --> OFF["offscreen PDF.js<br/>extractPdfText"]
    OFF --> TEXT["추출 텍스트"]
    SIZE -->|"2MB 초과"| PARTIAL["앞 2MB만 읽고 truncated 표시"]
    SIZE -->|"2MB 이하"| READ["전체 바이트 읽기"]
    PARTIAL --> DECODE["decodeText<br/>BOM·UTF-8·CP949 판별"]
    READ --> DECODE
    DECODE --> SCAN["scanText()<br/>문서 전체를 L1·규칙 L2로 검사<br/>NER 미사용"]
    TEXT --> SCAN
    SCAN --> RESULT["FileScanResult 이벤트<br/>파일명·매칭 값 없이 건수만"]
    RESULT --> NOTICE["입력창에 건수 안내<br/>업로드 흐름은 그대로 진행"]
```

## 13. 모델 학습·변환·전달 흐름 (Flowchart)

모델 담당 산출물이 확장 안 로컬 추론 자산으로 들어오는 경로.

```mermaid
flowchart LR
    KDPII["KDPII 공개 데이터<br/>train / valid / test"] --> AUG["증강 스크립트<br/>주소·생년월일·이름 반례"]
    AUG --> BIO["BIO 라벨 데이터"]
    BIO --> TRAIN["01_baseline_train.ipynb<br/>KoELECTRA-small 파인튜닝"]
    TRAIN --> EXPORT["02_onnx_export.ipynb<br/>safetensors → ONNX int8"]
    EXPORT --> CMP["03_onnx_compare.ipynb<br/>변환 전후 precision·recall·F1 비교"]
    CMP --> HANDOFF["pii-ner 폴더 전달<br/>model.onnx + tokenizer"]
    HANDOFF --> PUBLIC["extension/public/models/<br/>l2-onnx-aug-birth-addr-school-final-e6-1215-1131"]
    PUBLIC --> BUILD["pnpm build<br/>확장 패키지에 포함"]
    BUILD --> RUNTIME["offscreen 문서<br/>Transformers.js + ONNX Runtime Web"]
    RUNTIME --> DECODE["decodeNerTokens<br/>NAME·ADDRESS·SCHOOL·COMPANY·BIRTH"]
    DECODE --> CLIENT["watcher가 규칙 결과와 병합"]
```

## 14. 요구사항과 구현 모듈 매핑 (Flowchart)

보고서의 요구사항 대응표를 한 장으로 볼 수 있게 정리했다. 상태는 현재 코드 기준이다.

```mermaid
flowchart LR
    subgraph REQ["요구사항"]
        F01["F-01 L1 실시간 감지"]
        F02["F-02 L2 문맥형 감지"]
        F03["F-03 전송 직전 확인 팝업"]
        F04["F-04 마스킹·일반화"]
        F05["F-05 L3 조합 위험"]
        F06["F-06 사용자 치환 사전"]
        F07["F-07 도메인 화이트·블랙리스트"]
        F08["F-08 이미지 OCR 경고"]
        F09["F-09 보호 기록 장부"]
        F10["F-10 내 정보 금고"]
    end

    subgraph MOD["모듈"]
        L1["src/engine/l1/*<br/>정규식·Luhn·날짜·문맥"]
        L2["src/engine/l2Rules.ts<br/>offscreen NER"]
        SEND["sendHook.ts + automatic.ts<br/>자동 치환"]
        TRANS["src/engine/transform.ts<br/>renderPlan·planTransitionEdits"]
        NONE["구현 없음"]
        PHRASE["src/engine/phrases.ts<br/>문구 제외"]
        DOMAIN["src/shared/domain.ts<br/>도메인 허용 목록"]
        FILE["src/files/*<br/>텍스트·PDF 검사"]
        STATS["src/shared/stats.ts<br/>background.ts + options"]
        INLINE["ui.ts<br/>입력 중 항목별 메뉴"]
    end

    F01 --> L1
    F02 --> L2
    F03 -. 자동 치환으로 대체 .-> SEND
    F04 --> TRANS
    F04 --> INLINE
    F05 -. 미구현 .-> NONE
    F06 -. 제외 문구만 구현 .-> PHRASE
    F07 -. 허용 목록만 구현 .-> DOMAIN
    F08 -. 텍스트·PDF 검사만 구현 .-> FILE
    F09 --> STATS
    F10 -. 미구현 .-> NONE

    classDef done fill:#e6f4ea,stroke:#4f805d,color:#1f3d29
    classDef partial fill:#fff4e0,stroke:#b7791f,color:#5c3d00
    classDef missing fill:#fdecec,stroke:#b75a4b,color:#5c1f16
    class L1,L2,TRANS,STATS done
    class SEND,INLINE,PHRASE,DOMAIN,FILE partial
    class NONE missing
```
