# 작업 기록

작업 단위마다 무엇을 왜 바꿨는지 남긴다. 확정된 규칙·사실은 각 정본 문서에만 쓰고, 여기에는 요약과 파일명을 적는다.

| 번호 | 작업 | 파일 |
| --- | --- | --- |
| 033 | L2 마스킹 규칙과 선택 UI 너비 조정 | [033-l2-masking-and-control-width.md](033-l2-masking-and-control-width.md) |
| 032 | 하이라이트 사각형 위치, 크기 전환 애니메이션 제거 | [032-remove-highlight-position-transition.md](032-remove-highlight-position-transition.md) |
| 031 | NER 라벨 일반화와 입력창 경계 오버레이 | [031-ner-labels-editor-overlay-bounds.md](031-ner-labels-editor-overlay-bounds.md) |
| 030 | 옵션 테마 명시화와 선택 알약 공유 | [030-options-theme-segmented-controls.md](030-options-theme-segmented-controls.md) |
| 029 | 입력창 강조 좌표·구조화 정보 탐지·되돌림 안정화 | [029-highlight-ner-roundtrip.md](029-highlight-ner-roundtrip.md) |
| 028 | 전송 모달 제거·기본 처리 자동 적용·붙여넣기 검사 | [028-send-without-confirmation.md](028-send-without-confirmation.md) |
| 027 | 확장 UI·범위 쓰기·파일 검사 재구성 | [027-extension-rebuild.md](027-extension-rebuild.md) |
| 026 | 파일 첨부 텍스트 감지 기반 (UI·PDF·NER 제외) | [026-file-scan.md](026-file-scan.md) |
| 025 | 일괄 처리 단축키·보호 통계 | [025-shortcut-stats.md](025-shortcut-stats.md) |
| 024 | 문구 허용·차단 목록 | [024-phrase-lists.md](024-phrase-lists.md) |
| 023 | 처리 구간 강조가 앞 문구까지 덮던 문제 | [023-map-range-highlight.md](023-map-range-highlight.md) |
| 022 | 색상 자체의 곡선 보간으로 전환 수정 | [022-color-interpolation.md](022-color-interpolation.md) |
| 021 | 민감 상태 색 그라데이션 전환 | [021-highlight-state-transition.md](021-highlight-state-transition.md) |
| 020 | 전환 중 최신 입력·레이아웃 동기화 안정화 | [020-transition-state-stability.md](020-transition-state-stability.md) |
| 019 | 민감 구간별 전환 애니메이션과 처리 상태 강조 | [019-sensitive-range-animation.md](019-sensitive-range-animation.md) |
| 018 | 로컬 ONNX NER 모델과 일반화 연결 | [018-local-ner-model.md](018-local-ner-model.md) |
| 017 | 개별 항목 메뉴를 선택 이름으로 표시 | [017-word-menu-choice-labels.md](017-word-menu-choice-labels.md) |
| 016 | 감지 텍스트 배경 강조 통일 | [016-detected-text-highlight.md](016-detected-text-highlight.md) |
| 015 | 상태 배지를 입력창 왼쪽으로 이동 | [015-status-badge-position.md](015-status-badge-position.md) |
| 014 | 텍스트 전환 오버레이 글자색 고정 | [014-transition-copy-color.md](014-transition-copy-color.md) |
| 013 | 첨부 목업의 텍스트 굴림 애니메이션 복원 | [013-text-roll-animation.md](013-text-roll-animation.md) |
| 012 | 애니메이션 입력 끼어들기·알약 상태 복원 수정 | [012-interruptible-input.md](012-interruptible-input.md) |
| 011 | 전환 애니메이션을 끼어들 수 있게 재구성 | [011-interruptible-animation.md](011-interruptible-animation.md) |
| 010 | 선택 알약 즉시 이동 | [010-choice-pill-timing.md](010-choice-pill-timing.md) |
| 009 | 선택 UI 다듬기 (전환 지연·배지 위치·대비·연속 선택) | [009-choice-ui-polish.md](009-choice-ui-polish.md) |
| 008 | 선택 적용 흐름 재설계 (원문 복원·메뉴 유지·쓰기 직렬화) | [008-choice-flow-redesign.md](008-choice-flow-redesign.md) |
| 007 | 광범위 감사 후 구현·문서 정합화 | [007-audit-alignment.md](007-audit-alignment.md) |
| 006 | 이동 선택 알약 메뉴 | [006-choice-pill-menu.md](006-choice-pill-menu.md) |
| 005 | 민감 정보 강조·메뉴 상태·문구 조정 | [005-sensitive-highlight.md](005-sensitive-highlight.md) |
| 004 | 메뉴 펼침·글자 전환 애니메이션 | [004-transition-animation.md](004-transition-animation.md) |
| 003 | 인라인 개인정보 대안 메뉴 | [003-inline-warning-menu.md](003-inline-warning-menu.md) |
| 001 | 입력 요소·전송 자동 탐색 (사이트 셀렉터 제거) | [001-input-discovery.md](001-input-discovery.md) |
| 002 | 팝업과 전체 설정 페이지 | [002-settings-ui.md](002-settings-ui.md) |

## 적는 법

- 파일명은 `NNN-주제.md`. 번호는 끊기지 않게 이어 붙이고, 새 파일을 만들면 위 목록 맨 위에 한 줄 추가한다.
- 무엇을 바꿨는지, 왜 바꿨는지, 건드린 파일, 어떻게 검증했는지, 남은 일을 적는다.
- 날짜·작성자·실제 개인정보는 쓰지 않는다. 테스트 값은 가짜 값만 쓴다.
- 규칙 설명을 여기에 다시 쓰지 않는다. 정본 문서를 가리키고 요약만 남긴다.
