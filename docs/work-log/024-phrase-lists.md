# 024. 문구 허용·차단 목록

## 무엇을 바꿨나

사용자가 지정한 문구를 항상 무시(허용, 화이트리스트)하거나 항상 잡는(차단, 블랙리스트) 기능을 넣었다. 설정 페이지에 도메인 허용·차단과 같은 모양의 **문구** 절을 추가했다. 기존 절은 건드리지 않았다.

- `src/engine/phrases.ts`: 문구 정규화, 허용 문구 판정, 차단 문구 탐지(`custom` 종류, 점수 1)
- `detectSync`가 차단 문구를 함께 찾고, `filterAndMerge`가 허용 문구를 공백·대소문자 무시로 거른다
- `storage.ts`: `getPhraseLists`·`addPhrase`·`removePhrase`·`clearPhrases`. 두 목록에 같은 문구가 겹치지 않게 옮긴다
- 콘텐츠 스크립트가 `exceptions`·`blockedPhrases` 변경을 듣고 새로고침 없이 다시 검사한다
- `custom` 마스킹은 `x`, 일반화는 `[비공개]`. 라벨 표에 `차단 문구` 한 줄 추가
- 설정 페이지 `문구` 절: 허용·차단 목록 칩, 입력·추가(Enter, 한글 조합 중 Enter 제외), × 삭제, 잘못된 입력 안내. 다른 탭에서 바뀌어도 `onChanged`로 맞춘다

규칙은 [`../04-client-implementation.md`](../04-client-implementation.md) 설정 화면 절의 "문구 허용·차단 목록"에 있다.

## 왜

탐지기가 모르는 사내 코드명·프로젝트명은 놓치고, 자기 회사 대표 메일처럼 늘 쓰는 값은 매번 경고가 떠서 번거롭다. 사용자가 직접 정한 문구로 둘 다 조정할 수 있게 했다. 입력 중 탐지된 값을 자동으로 저장하지 않는다는 원칙은 그대로다.

## 바꾼 파일

- `extension/src/engine/phrases.ts` (새 파일), `extension/src/engine/index.ts`, `extension/src/engine/transform.ts`
- `extension/src/shared/types.ts`, `extension/src/shared/storage.ts`
- `extension/entrypoints/content/index.ts`, `extension/entrypoints/content/state.ts`, `extension/entrypoints/content/ui.ts`(라벨)
- `extension/entrypoints/options/OptionsApp.tsx`(라벨, `문구` 절)
- `extension/tests/engine/phrases.test.ts` (새 파일)
- 문서: `docs/04-client-implementation.md`

## 검증

- `pnpm compile`, `pnpm test`(7개 파일·110개), `wxt build` 통과
- Chrome + CDP, 가짜 chatgpt.com 입력창에 `프로젝트 블루문 … minjun.kim@naver.com, 전화 010-1234-5678` 입력 후 탭을 그대로 둔 채 저장소만 변경
  - 차단 `블루문`, 허용 `MinJun.Kim@Naver.com` 저장 → `블루문` 강조 추가, 메일 강조 사라짐(대소문자 무시)
  - 두 목록 삭제 → 원래 상태로 복귀, 콘솔 오류 0건
- 설정 페이지 `문구` 절에서 차단 `블루문`, 허용 `MinJun.Kim@Naver.com` 입력·추가 → 저장소에 `블루문`, `minjun.kim@naver.com` 저장, 열린 입력창에 바로 반영. `a` 입력 시 "두 글자 이상" 안내. × 로 `블루문` 삭제 → 입력창 강조도 사라짐
- manifest 권한 변화 없음 (`storage`, `offscreen`)

## 남은 일

- 확인창·배지에서 "항상 무시"로 바로 허용 목록에 넣는 버튼은 화면 작업과 함께 정한다
