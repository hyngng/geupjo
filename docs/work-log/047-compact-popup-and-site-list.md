# 팝업 간소화와 사이트 목록 너비

사이트 화이트리스트의 고정 스크롤 영역은 유지하면서 별도 배경을 없앴다. 각 도메인 알약의 너비를 입력창 너비에 맞췄다. 팝업은 방패·제품명·보호 토글·설정 아이콘만 남기고 상태 카드, 사이트명, 통계 문구를 제거했다. 설정 아이콘 버튼은 토글 높이와 같은 지름으로 만들었다.

변경 파일: `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/popup/App.tsx`, `extension/src/ui/style.css`.

검증: `npm run compile`, `npm run build`, `git diff --check` 통과.
