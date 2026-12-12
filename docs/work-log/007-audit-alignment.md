# 광범위 감사 후 구현·문서 정합화

감사에서 확인한 규칙 L2 탐지 누락, 전역 허용 목록의 입력 검사 우회 누락, 빠른 사용자 편집 뒤 원문 스냅샷의 잔존 가능성을 수정했다. 키보드로 개별 민감 정보 메뉴를 여는 조작도 추가하고, 실제로 구현되지 않은 보호 이력 전송 코드를 제거했다. 구현 상태와 한계를 정본 문서에 맞췄다.

주요 파일: `extension/src/engine/`, `extension/src/shared/`, `extension/entrypoints/content/`, `extension/entrypoints/options/`, `extension/tests/`, `docs/01-team-overview.md`, `docs/03-client-architecture.md`, `docs/04-client-implementation.md`, `docs/05-client-ner-integration.md`.

검증: `extension`에서 `node_modules/.bin/tsc.cmd --noEmit`, `node_modules/.bin/vitest.cmd run` (4개 파일, 87개 통과), `node_modules/.bin/wxt.cmd build`를 실행해 모두 통과했다.

남은 일: NER 모델·offscreen 연결, L3 조합 위험 점수, 세 지원 사이트에서 최신 인라인 UI 회귀 시험은 구현·검증 범위 밖으로 명시했다.
