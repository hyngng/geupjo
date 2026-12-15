# 028. 전송 모달 제거·기본 처리 자동 적용·붙여넣기 검사

Enter·전송 버튼·form submit 시 나타나던 개인정보 확인 모달과 호출 경로를 제거했다. 이제 신뢰 판정을 통과한 감지는 유형별 기억값 또는 기본 처리 방식으로 자동 치환한 뒤 전송한다. 입력창 메뉴에서 이미 직접 처리하거나 원문 유지한 항목은 덮어쓰지 않는다. 지원되는 contextual 일반화가 없으면 마스킹한다. 제한 시간 안에 로컬 NER 검사가 끝나지 않으면 비모달 안내를 띄우고 해당 전송을 멈춘다. 붙여넣기는 `paste` 이후 편집기에 실제 반영된 텍스트를 검사한다.

신뢰 판정과 자동 계획은 `extension/src/engine/index.ts`, `extension/src/engine/automatic.ts`에 둔다. 전송 연결과 모달 제거는 `extension/entrypoints/content/sendHook.ts`, `extension/entrypoints/content/ui.ts`에 있다. 붙여넣기 이벤트 검사는 `extension/entrypoints/content/watcher.ts`에 연결했다. 아키텍처 설명은 `docs/03-client-architecture.md`, `docs/04-client-implementation.md`에 있다.

검증:

- `pnpm compile` — 통과 (`tsc --noEmit`).
- `pnpm test` — 통과, 14개 파일·161개 테스트. 자동 처리 정책 테스트 포함.
- `pnpm build` — Chrome MV3 프로덕션 빌드 통과. 콘텐츠 스크립트는 66.56KB이며 전송 확인 모달 코드가 포함되지 않는다.

실제 웹 앱의 전송 버튼·Enter 동작과 붙여넣기 후 편집기 업데이트는 브라우저에서 별도 수동 확인이 필요하다.
