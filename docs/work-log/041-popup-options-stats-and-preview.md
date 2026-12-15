# 팝업·설정 통계와 감지 유형 미리보기 통일

통계 보관 기간을 설정 화면의 알약 선택으로 통일하고, 해당 기간을 실제 통계 정리와 7일·주별 막대 그래프에 연결했다. 비어 있는 기간에도 점선 막대가 유지된다. 개인정보·알림 설정에는 동일한 샘플 문장을 넣어 탐지 종류와 알림 강도 변경이 강조 표시로 바로 드러나게 했다. 감지 종류, 통계 주요 유형, 팝업 통계에서 같은 로컬 선 아이콘 세트를 사용하고, 팝업 상태와 설정 진입점을 단순화했다.

변경 파일: `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/popup/App.tsx`, `extension/entrypoints/background.ts`, `extension/src/ui/DetectionTypeIcon.tsx`, `extension/src/ui/style.css`, `docs/01-team-overview.md`, `docs/03-client-architecture.md`, `docs/04-client-implementation.md`.

검증: 로컬 Vitest 18개 파일·176개 테스트, `tsc --noEmit`, Chrome 확장 production build, `git diff --check`가 통과했다. production build는 기존 대형 청크 경고를 출력했다.
