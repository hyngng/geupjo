# L2 마스킹 규칙과 선택 UI 너비 조정

- 이름 마스킹은 첫 글자를 남기고 나머지 글자를 `x`로 바꾼다. 생년월일은 숫자만 `*`로 바꾸고 날짜 구분자·단위는 유지한다. 주소는 전체 문자열을 마스킹한다.
- 회사·학교 일반화는 NER 라벨 대신 `회사`, `학교`로 표시한다. 다른 문맥형 유형은 NER 라벨 일반화를 유지한다.
- 설정의 세그먼트 선택 컨트롤에 걸려 있던 고정 최대 너비를 제거해 옵션 내용에 맞게 표시한다. 기본 처리와 테마 선택의 빈 공간을 줄인다.
- 변경 파일: `extension/src/engine/transform.ts`, `extension/src/ui/style.css`, `extension/tests/engine/render-plan.test.ts`, `docs/04-client-implementation.md`, `docs/06-model-handoff.md`.
- 검증: `pnpm compile`, `pnpm test`, `pnpm build`, `git diff --check`.
