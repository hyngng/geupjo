# 파일 첨부 텍스트 감지 기반

지원 사이트의 파일 선택·드롭·붙여넣기에서 텍스트 파일을 로컬에서 읽어 기존 L1·규칙 L2로 개인정보를 찾는 내부 경로를 추가했다. UI·업로드 차단·파일 수정은 없다. PDF는 `pdf-pending`으로 건너뛰고, NER은 쓰지 않는다(`nerApplied: false`).

## 바꾼 파일

- `extension/src/files/types.ts`, `kinds.ts`, `decode.ts`, `limits.ts`, `scan.ts`, `events.ts`
- `extension/entrypoints/content/fileWatcher.ts`
- `extension/entrypoints/content/index.ts` — 파일 감시 설치
- `extension/tests/files/kinds.test.ts`, `decode.test.ts`, `scan.test.ts`, `events.test.ts`
- `docs/08-file-scan.md`, `docs/03-client-architecture.md`, `docs/site-survey.md`, `docs/01-team-overview.md`, `docs/README.md`

## 검증

- `extension`에서 `node_modules/.bin/tsc.cmd --noEmit` 통과
- `node_modules/.bin/vitest.cmd run` — 10개 파일, 130개 테스트 통과
- `node_modules/.bin/wxt.cmd build` 통과
- 브라우저에서 실제 사이트 첨부 시험은 하지 않았다.

## 남은 일

- PDF 스파이크: 실제 확장 offscreen에서 한글 텍스트 PDF·HWP 변환 PDF 추출, 스캔 PDF 구분, CSP 변경·외부 요청 없음 확인
- 파일 NER은 offscreen 추론 큐(입력 요청 우선)와 함께 붙인다
- 경고 UI와 사용자 노출 문구
- 지원 사이트에서 `change`·`drop`·`paste` 첨부가 정상 업로드되는지, 외부 네트워크 요청이 0건인지 수동 시험
