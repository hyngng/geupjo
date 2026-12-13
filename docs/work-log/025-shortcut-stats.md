# 025. 일괄 처리 단축키와 보호 통계

## 무엇을 바꿨나

- 채팅 입력창에서 `Alt+Q`를 누르면 감지된 개인정보를 한 번에 마스킹한다. 배지의 '전체' 선택과 같은 `makeChoiceHandler` 경로를 써서 애니메이션·원문 되돌리기가 같게 동작한다. 일괄 일반화·원문 되돌리기 단축키도 추가했다(기본 키 없음).
- 설정 페이지에 단축키 목록과 `chrome://extensions/shortcuts` 바로가기를 넣었다. Chrome이 확장의 키를 직접 바꾸지 못하므로 현재 키를 보여 주기만 한다.
- 보호 통계를 옵트인으로 넣었다. 실제 전송될 때 날짜·사이트·종류·처리 방식별 **개수만** `storage.local`에 저장하고 원문·실제 값은 저장하지 않는다. 90일이 지난 기록은 저장할 때 지우고, 설정에서 직접 지울 수 있다.
- 사이트는 background가 보낸 탭 주소에서 읽어 지원 사이트 3곳만 기록한다. 여러 탭의 쓰기가 겹치지 않도록 background 한 곳에서 순서대로 처리한다.
- 사용자가 지정한 차단 문구(`custom`)도 통계 종류로 받는다. `ALL_PII_TYPES`에는 넣지 않지만 통계 저장 형식에서는 별도로 허용하고, 화면 라벨은 '차단 문구'로 표시한다.

## 왜

입력 중 이미 처리한 항목까지 전송 순간에 다시 고르게 하지 않으려면 일괄 처리 단축키가 필요하다. 보호 통계는 사용자가 효과를 확인할 수 있게 하되, 개인정보 보호 도구가 원문을 쌓아 두면 안 되므로 옵트인·개수만 저장·90일 보관으로 제한했다.

## 바뀐 파일

- 콘텐츠: `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/sendHook.ts`
- background: `extension/entrypoints/background.ts`
- 화면: `extension/entrypoints/options/OptionsApp.tsx`, `extension/entrypoints/popup/App.tsx`, `extension/src/ui/StatsView.tsx`, `extension/src/ui/useStats.ts`, `extension/src/ui/style.css`
- 공용: `extension/src/shared/messages.ts`, `extension/src/shared/stats.ts`, `extension/src/shared/storage.ts`, `extension/src/shared/types.ts`
- 설정: `extension/wxt.config.ts` (단축키 정의, 권한 추가 없음)
- 테스트: `extension/tests/shared/stats.test.ts`
- 문서: `docs/01-team-overview.md`, `docs/03-client-architecture.md`

## 검증

- `pnpm test`: 8개 파일, 124개 통과 (통계 테스트에 차단 문구 항목 추가)
- `pnpm compile`, `wxt build` 통과. manifest 권한은 `storage`, `offscreen` 그대로다.
- Chrome에서 ChatGPT·Gemini·Claude 입력창에 `Alt+Q`를 눌러 일괄 마스킹, 설정의 단축키 표시, 통계 기록·표시·지우기를 확인했다.

## 남은 일

- 전송 통계는 실제 사이트에서 전송이 성공한 경우를 기준으로 세므로, 사이트가 전송을 거부하면 개수가 실제와 다를 수 있다.
- `Alt+Q`가 다른 확장과 겹치면 Chrome이 기본 키를 비울 수 있다. 설정 화면의 '지정 안 됨' 안내로 처리한다.
