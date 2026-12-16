# 도메인 화이트리스트와 입력 버튼 정리

사이트 규칙 화면을 도메인 화이트리스트로 명명하고, 도메인별 확인 모드를 만들던 버튼과 블랙리스트 설정·판정 경로를 제거했다. 이전 저장 데이터의 블랙리스트 값은 설정 로드 때 버린다. 사이트 목록 영역은 테두리 없는 테마별 저채도 배경으로 바꾸고, 파비콘·도메인·삭제 버튼 행을 유지한다. 추가와 삭제 아이콘은 SVG를 중앙 정렬하는 공통 버튼 구조로 바꿨다.

변경 파일: `extension/entrypoints/options/OptionsApp.tsx`, `extension/src/shared/types.ts`, `extension/src/shared/storage.ts`, `extension/src/engine/index.ts`, `extension/src/engine/automatic.ts`, `extension/src/files/scan.ts`, `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/state.ts`, `extension/entrypoints/content/sendHook.ts`, `extension/entrypoints/content/fileWatcher.ts`, `extension/src/ui/controls.tsx`, `extension/src/ui/style.css`, 관련 엔진·파일 검사 테스트.

검증: `npm run compile`, `npm run test`(18개 파일·178개 테스트 통과), `npm run build`, `git diff --check` 통과. `corepack pnpm test`는 레지스트리 DNS 연결 실패로 pnpm을 가져오지 못해 로컬 설치 스크립트로 테스트했다.
