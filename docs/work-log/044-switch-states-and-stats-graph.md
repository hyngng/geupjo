# 스위치 상태 대비와 통계 그래프 모션

탐지 항목의 비활성 상태를 더 분명하게 보이도록 조정하고, 옵션·팝업·일반 설정에서 쓰는 토글을 공통 컨트롤과 테마별 기본·hover 색상 토큰으로 통일했다. hover 시 전역 버튼 hover 색이 토글 트랙이나 사이트 규칙 동작 버튼을 덮지 않게 상태별 선택자와 대비 있는 외곽선을 적용했다. 통계 그래프의 기록 삭제 UI는 제거했다. 그래프는 실제 집계만 표시한다. 7일은 요일 7칸, 30일은 같은 폭의 4주 칸, 90일은 같은 폭의 3달 칸으로 집계한다. 값이 없는 칸은 4px 최소 높이로 유지하고 그래프 영역 높이는 76px로 고정했다. 막대는 순차적으로 나타나고 높이와 기간 미사용 상태가 부드럽게 바뀐다.

변경 파일: `extension/src/ui/controls.tsx`, `extension/src/ui/style.css`, `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/popup/App.tsx`.

검증: `git diff --check`와 `npm run build` 통과. Vitest는 실행하지 않았다.

남은 일: 브라우저에서 다크·라이트 토글 대비와 통계 기간별 그래프를 시각 확인한다.
