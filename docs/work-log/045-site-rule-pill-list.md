# 사이트 규칙 알약 목록

사이트 규칙을 표 대신 고정 높이의 스크롤 영역과 전체 너비 알약 행으로 표시한다. 각 행은 브라우저 캐시의 사이트 파비콘, 도메인, 기존 동작 전환, 삭제 순서로 구성하고, 빈 상태에서도 목록 영역 높이를 유지한다. 외부 파비콘 서비스 요청은 사용하지 않는다.

변경 파일: `extension/entrypoints/options/OptionsApp.tsx`, `extension/src/ui/style.css`.

검증: `npm run build`, `git diff --check` 통과.

남은 일: 브라우저에서 사이트 파비콘 로드와 긴 목록 스크롤을 시각 확인한다.
