# 002. 팝업과 전체 설정 페이지

## 무엇을 바꿨나

아이콘 클릭 시 열리는 팝업을 실제 UI로 바꾸고, 별도 설정 탭을 추가했다. 이전 팝업은 WXT 기본 화면(`count is 0`)이었다.

| 영역 | 바뀐 점 |
| --- | --- |
| 팝업 | 보호 상태·감지 건수, ON/OFF, "설정 열기" |
| 설정 페이지 | 켜기·끄기, 탐지 종류, 알림 강도, 기본 처리, 도메인 허용·차단, 기본값 복원 |
| 설정 반영 | `browser.storage.onChanged`로 새로고침 없이 콘텐츠 스크립트에 적용 |
| 공용 UI | `src/ui/`에 스위치·선택 컴포넌트와 설정 훅을 모음 |

팝업·설정 화면의 자세한 구조는 [`../04-client-implementation.md`](../04-client-implementation.md) §8에 있다.

## 왜

- 상용 확장처럼 아이콘에서 상태를 바로 보고, 전체 설정은 별도 페이지에서 편하게 바꾸려고 했다.
- 설정을 바꿀 때마다 탭을 새로고침해야 하면 실제 사용에서 불편하다.
- 권한을 늘리지 않고 구현할 수 있었다. `storage`는 이미 있고 `openOptionsPage()`는 별도 권한이 필요 없다.

## 바꾼 파일

- `extension/entrypoints/popup/`: `App.tsx`, `main.tsx`, `index.html` 교체. 기본 CSS 2개 삭제
- `extension/entrypoints/options/`: `index.html`, `main.tsx`, `OptionsApp.tsx` 신규. `manifest.open_in_tab = true`
- `extension/src/ui/`: `controls.tsx`, `useSettings.ts`, `style.css` 신규
- `extension/src/shared/storage.ts`: `resetSettings()` 추가
- `extension/src/shared/domain.ts`: 호스트명 정규화 신규
- `extension/src/shared/messages.ts`: 팝업이 감지 건수를 물어보는 메시지 추가
- `extension/entrypoints/content/index.ts`: 저장소 변경 구독, 건수 응답
- 문서: `01`, `03`, `04` §8, `05`

## 지킨 것

- 권한은 `storage`·`offscreen`·지원 사이트 3곳 그대로. 매니페스트의 `options_ui`만 생김.
- 실제 개인정보·탐지 원문은 설정에 저장하지 않는다. 그래서 사전·예외 목록은 넣지 않았다.
- L2 종류 스위치는 `NER_ENABLED = false`인 동안 비활성으로 표시한다.

## 검증

- `corepack pnpm compile`, `corepack pnpm test`(80개), `corepack pnpm build` 통과.
- 매니페스트 확인: 권한 변화 없음, `options_ui.open_in_tab = true`, `action.default_popup = popup.html`.
- 로컬 빌드를 Edge에 싣고 CDP로 확인했다.
  - 설정 페이지 열림, 스위치 15개(전체 + L1 8 + L2 6), 저장값 읽기·쓰기
  - 보호 끄기 → 확인 창 없음 / 다시 켜기 → 새로고침 없이 확인 창 열림
  - 도메인 추가(`example.com`)가 저장소에 반영
  - 팝업에 상태와 "설정 열기" 표시, 확장 페이지 콘솔 오류 없음

## 남은 일

- 설정 항목 중 `strictMode`·`idleDelayMs`·`logConsent`는 아직 미확정이라 화면에 넣지 않았다.
- 사용자 사전·예외 목록은 저장값에 실제 개인정보가 들어갈 수 있어 보류했다. 해시나 일반화된 형태로 저장하는 방안을 정한 뒤에 추가한다.

## 상태

커밋·푸시 없이 `feature/editor-auto-discovery` 브랜치의 작업 트리에 있다.
