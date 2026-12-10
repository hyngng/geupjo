# 05. NER 연결과 클라이언트 할 일

> NER 모델을 확장에 어떻게 붙이는지, 지금 어디까지 확인했는지.

## 1. 현재 상태

- `extension/entrypoints/offscreen/`과 `extension/public/models/`에는 실행 코드와 모델 파일이 없다.
- `extension/entrypoints/background.ts`는 초기화만 하며 NER 요청 중계를 구현하지 않았다.
- `NER_ENABLED`는 `false`다. 이름·주소·송장·생년월일은 `src/engine/l2Rules.ts`의 로컬 규칙으로 탐지하고, 회사·학교는 탐지하지 않는다.
- 외부 모델 다운로드는 저장소 프라이버시 규칙상 허용하지 않는다. 모델 파일과 런타임 자산이 확장에 포함되기 전까지 NER은 연결하지 않는다.

## 2. NER 연결에 필요한 작업

1. 승인된 모델 산출물과 실행 런타임을 `extension/public/models/` 아래 로컬 파일로 전달한다.
2. offscreen 엔트리와 background 중계기를 추가하고, 요청에 버전·문장 오프셋을 연결한다.
3. L1이 이미 확정한 구간을 제외한 후보만 전달하고, 반환된 오프셋을 원문 위치로 복원한다.
4. 가짜 입력으로 모델 로딩, 동시 L1·NER 탐지, 지연, 외부 네트워크 요청 0건을 확인한 뒤 스위치를 켠다.

모델이 포함되지 않은 현재 빌드에서는 아래 실행 절차를 사용할 수 없다.

## 3. 직접 실행해 보기

`pnpm dev`로 뜬 브라우저(퍼즐 아이콘에 "개인정보 지킴이"가 있는 창)에서 ChatGPT·Gemini·Claude 중 하나를 열고 시험한다. **테스트에는 가짜 값만 쓴다.**

**개발 프로필(로그인 유지).** web-ext는 기본적으로 실행할 때마다 임시 프로필을 만들어 로그인 상태를 버린다. 매번 로그인하지 않으려면 `extension/web-ext.config.ts`(gitignore 대상, 개인 설정)에 고정 프로필을 지정한다.

```ts
export default defineWebExtConfig({
  chromiumProfile: 'C:\\Users\\<사용자>\\AppData\\Local\\p-silmu\\edge-dev-profile',
  keepProfileChanges: true,
});
```

`keepProfileChanges` 없이 `chromiumProfile`만 두면 web-ext가 프로필을 임시로 복사한 뒤 변경을 버리므로 둘 다 필요하다. ChatGPT는 로그아웃 첫 화면(`textarea`)과 로그인 후 대화 화면(`contenteditable`) 모두 검사하므로 어느 쪽에서 시험해도 된다.

| # | 입력 | 기대 결과 |
| --- | --- | --- |
| 1 | `연락처 010-1234-5678` | 배지 "민감 정보 1개" |
| 2 | 위 입력 후 Enter → 마스킹 | `연락처 010-****-****`로 전송 |
| 3 | `주민번호 030512-3123456` → 일반화 | `주민번호 20대 초반`으로 전송 |
| 4 | `오늘 날씨 어때?` | 팝업 없이 바로 전송 |

## 4. 클라이언트 할 일

| 순서 | 할 일 | 상태 |
| --- | --- | --- |
| 1 | 승인된 로컬 모델·런타임 전달 및 무결성 확인 | 미착수 |
| 2 | offscreen 실행과 background 중계 구현 | 미착수 |
| 3 | NER 후보 구간·오프셋 연결, 성능·프라이버시 검증 | 미착수 |
