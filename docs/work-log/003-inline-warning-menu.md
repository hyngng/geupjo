# 인라인 개인정보 대안 메뉴

입력창 오른쪽 아래에 감지 건수와 전체 처리 메뉴를 두고, 감지된 단어를 눌러 해당 항목의 대안을 적용하도록 바꿨다. 가림·일반화는 입력창에 즉시 반영하고, 전체 메뉴의 원문은 확장이 변경하기 전 문장을 복원한다. 직접 입력을 수정하면 복원 스냅샷을 폐기한다.

## 변경 파일

- `extension/entrypoints/content/ui.ts`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/entrypoints/content/watcher.ts`
- `extension/src/engine/transform.ts`
- `extension/tests/engine/l1.test.ts`
- `docs/03-client-architecture.md`
- `docs/04-client-implementation.md`

## 검증

- `node_modules/.bin/tsc.cmd --noEmit` — 통과
- `node_modules/.bin/vitest.cmd run` — 4개 파일, 80개 테스트 통과
- `corepack pnpm compile`, `corepack pnpm test` — Corepack이 pnpm 버전을 조회하려 했으나 네트워크 DNS 연결 실패. 기존 `node_modules`의 실행 파일로 같은 검사를 완료했다.
- 실제 ChatGPT·Gemini·Claude 화면에서 메뉴 배치와 입력 반영은 확인하지 않았다.

## 남은 일

- 글자 롤링 애니메이션과 처리한 항목별 원문 복원을 추가한다.
- 텍스트 영역·일반 input의 밑줄 오버레이 및 편집기별 위치 동작을 실제 지원 사이트에서 확인한다.
- 밑줄 항목의 키보드 탐색과 단어 메뉴의 위쪽 배치 규칙을 보완한다.
