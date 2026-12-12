# 08. 파일 첨부 텍스트 감지

지원 사이트에서 사용자가 선택·드롭·붙여넣은 텍스트 파일을 브라우저 안에서 읽어 기존 L1·규칙 L2로 개인정보를 찾는다. 이번 단계는 **감지만** 한다. 파일 내용을 바꾸지 않고, 업로드를 막지 않으며, 결과 UI도 없다.

## 1. 범위

| 구분 | 처리 |
| --- | --- |
| 지원 텍스트 | `.md`, `.markdown`, `.txt`, `.text`, `.csv`, `.tsv`, `.json`, `.jsonl`, MIME `text/*`, `application/json`, `application/x-ndjson`, `application/csv` |
| PDF | 읽지 않는다. `kind: pdf`, `status: skipped`, `reason: pdf-pending`으로 남긴다. 파서·한글 CMap 스파이크 뒤 별도 PR에서 구현한다 |
| 그 외 | `status: skipped`, `reason: unsupported-type`. `.docx`·`.xlsx`·`.hwpx`는 백로그 |
| NER | 이번 단계에서 쓰지 않는다. 결과에 `nerApplied: false`를 남긴다 |

지원 사이트의 파일 입력을 모두 보되, 채팅 첨부만 골라내는 사이트별 셀렉터는 두지 않는다. 수집 이벤트 규칙은 [`site-survey.md`](site-survey.md)에 있다.

파일은 사용자가 고른 뒤 사이트가 업로드를 시작할 수 있으므로, 이 기능은 **사후 경고**다. 유출을 막는 가드가 아니다.

## 2. 읽기와 디코딩

- 텍스트 파일은 `file.slice(0, 2MB)`까지만 읽고, 그보다 크면 `truncated: true`로 남긴다.
- BOM이 있으면 UTF-8·UTF-16LE·UTF-16BE로 읽는다. BOM이 없으면 UTF-8을 먼저 시도하고, 실패하면 CP949(EUC-KR)로 읽는다.
- NUL 바이트나 제어문자 비율이 높으면 바이너리로 보고 `skipped: binary`.
- 확장자와 실제 내용이 다를 수 있으므로 `%PDF-` 시그니처를 확인한다.
- 빈 파일·읽기 실패·검사 실패는 각각 `empty`·`read-failed`·`scan-failed`로 남기고 업로드에는 관여하지 않는다.

## 3. 탐지

- 문서 전체를 `detectSync`에 한 번 넣는다. 문장별로 자르면 라벨과 값이 다른 줄에 있을 때 주변 문맥(±20자)이 사라져 계좌번호 같은 항목을 놓친다.
- 활성 유형(`enabledTypes`), 예외 목록, 경고 강도(`alertLevel`), 도메인 블랙리스트를 기존 입력 검사와 똑같이 적용한다.
- `judge`로 `popup`·`review`·`ignore`를 판정한다. `ignore`도 결과 배열에는 남기지만 `counts.visible`에는 넣지 않는다.
- 텍스트는 최대 500,000자까지 검사하고 `truncated`로 표시한다.
- NER을 쓰지 않으므로 이름·주소는 규칙 L2가 문맥으로 잡는 경우 외에는 놓친다.

## 4. 결과 전달

- 결과는 콘텐츠 스크립트 안의 내부 이벤트(`onFileScanResult`)로만 전달한다. `window` CustomEvent·`postMessage`를 쓰지 않아 페이지가 결과를 들을 수 없다.
- 파일명과 매칭된 실제 값은 메모리에만 둔다. `storage`에 저장하지 않고 네트워크로 보내지 않는다.
- 팝업의 입력 감지 건수에는 파일 결과를 섞지 않는다.
- 개발 모드(`wxt dev`)에서는 건수·유형·소요 시간만 콘솔에 남긴다. 파일명과 매칭 텍스트는 로그에 남기지 않는다.

## 5. 한계와 다음 작업

- 경고 UI가 없다. 결과를 소비하는 화면은 다음 작업이다.
- PDF는 아직 읽지 않는다. 스파이크 통과 기준은 ① 실제 확장의 offscreen에서 한글 텍스트 PDF와 HWP 변환 PDF 추출 ② 스캔 PDF를 `skipped`로 구분 ③ CSP 변경·외부 요청 없음이다.
- NER은 offscreen 추론 큐와 함께 M3에서 붙인다. 입력창 NER의 지연을 늘리지 않도록 파일 요청은 양보해야 한다.
- iframe·`showOpenFilePicker`·닫힌 shadow DOM에서 일어나는 첨부는 현재 수집 규칙으로 잡지 못한다.
- `.docx`·`.xlsx`·`.hwpx`와 스캔 PDF의 OCR은 범위 밖이다.
