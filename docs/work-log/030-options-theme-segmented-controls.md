# 옵션 테마 명시화와 선택 알약 공유

- 옵션 화면의 글자·배경·컨트롤 색을 라이트/다크 테마 변수에 연결하고, 제목·본문·설명·탭·보조 문구의 글자 크기를 역할별 토큰으로 지정했다.
- 본문 좌우 여백을 늘리고 구분선을 제거했다. 탐지 항목과 그룹 제목을 우측 정렬했다.
- 종류별 처리 기억을 제거해 입력창 선택이 감지 유형별 기본값으로 저장되지 않게 했다. 이후 자동 처리는 전역 기본값을 사용한다. 사이드바 하단 문구와 상태 뱃지 설명도 제거하고 버전을 `v1.0.0`으로 표시했다.
- 설정과 입력창 처리 메뉴가 같은 선택 알약 클래스와 위치 계산 함수를 사용하도록 맞췄다.
- 변경 파일: `extension/src/ui/style.css`, `extension/src/ui/segmentedControl.ts`, `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/content/ui.ts`, `extension/entrypoints/content/index.ts`, `extension/src/engine/automatic.ts`, `extension/src/shared/types.ts`, `extension/src/shared/storage.ts`.
- 검증: `pnpm compile`, `pnpm test`, `pnpm build`, `git diff --check`.
