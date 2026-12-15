# 레거시 상태·UI·저장 API 정리

- 연결되지 않은 탭별 감지 건수 메시지와 설정 변경 메시지를 제거했다. 설정 저장소 구독이 실제 갱신 경로이며, 팝업은 통계 저장소를 읽는다.
- 현재 화면과 연결되지 않은 예전 통계 화면, 통계 삭제 훅, 설정 초기화·사전 API, 옛 컨트롤과 스타일을 제거했다. 저장소의 기존 사용자 데이터는 삭제하지 않았다.
- 통계 활성 상태는 `statsPeriod` 하나로 계산하고 구버전 `statsEnabled` 값만 읽어 마이그레이션한다. 문구 허용 목록 API는 실제 데이터 형태인 단일 문자열 배열을 직접 사용한다.
- 편집기별 남은 탐지 건수 계산을 `DocumentState`에 모아 배지와 문서 상태가 같은 계산을 사용한다.
- 변경 파일: `extension/entrypoints/background.ts`, `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/sendHook.ts`, `extension/entrypoints/content/state.ts`, `extension/entrypoints/options/OptionsApp.tsx`, `extension/src/shared/messages.ts`, `extension/src/shared/storage.ts`, `extension/src/shared/stats.ts`, `extension/src/shared/types.ts`, `extension/src/ui/controls.tsx`, `extension/src/ui/StatsView.tsx`, `extension/src/ui/useSettings.ts`, `extension/src/ui/useStats.ts`, `extension/src/ui/style.css`, `extension/tests/shared/storage.test.ts`, `docs/03-client-architecture.md`, `docs/04-client-implementation.md`.
- 검증: `npm run test` 19개 파일·184개 테스트 통과, `npm run compile` 통과, `npm run build` 통과.
- 남은 일: 없음.
