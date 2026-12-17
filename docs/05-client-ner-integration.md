# 05. NER 연결과 클라이언트 할 일

> NER 모델을 확장에 어떻게 붙이는지, 지금 어디까지 확인했는지.

## 1. 현재 상태

- `extension/entrypoints/offscreen/`에서 Transformers.js와 ONNX Runtime Web으로 로컬 토큰 분류 모델을 실행한다.
- `extension/entrypoints/background.ts`는 offscreen 문서를 열고 요청·응답을 중계한다. content script는 문장별 NER 결과를 L1·규칙 L2 결과와 병합한다.
- 번들 모델은 최종 모델 `l2-onnx-aug-birth-addr-school-final-e6-1215-1131`이다. offscreen은 BIO 디코딩 직후 `refineNerSpans()`로 직장명 제거와 후처리를 적용한다.
- `NER_ENABLED`는 켜져 있다. 모델 로딩이나 추론에 실패하면 기존 규칙 탐지로 계속 진행한다.
- 모델과 ONNX WASM은 확장에 동봉된 로컬 파일만 사용한다. Transformers.js의 원격 모델과 브라우저 캐시는 비활성화한다.
- WordPiece 토큰을 구간으로 묶을 때 점수는 토큰 점수의 산술 평균이 아니라 최댓값을 쓴다. 모델 평가가 argmax 라벨만 사용하므로 클라이언트도 그 판정을 보존한다.
- offscreen은 요청 문장을 한 번에 배치하지 않고 문장별로 추론한다. int8 모델에서 배치 패딩·구성에 따라 같은 문장의 점수가 달라지는 것을 막기 위해서다.
- NER 탐지는 `source: 'ner'`로 표시한다. `judge()`는 NER argmax 구간을 점수로 다시 걸러내지 않고 모두 표시한다. `보통`에서 `0.8` 미만은 `review`, 그 외는 알림 강도와 무관하게 `protect`다.
- 클라이언트는 `INVOICE` 라벨을 `invoice`로 디코딩할 수 있다. 현재 번들 모델의 라벨은 `NAME`, `ADDRESS`, `SCHOOL`, `COMPANY`, `BIRTH` 5종이므로 송장번호는 규칙 L2가 탐지한다.
- 최종 모델의 BIO 구간은 `src/engine/nerPostprocess.ts`에서 표시 전에 다듬는다: 직장명(`COMPANY`) 제거, 생년월일 끝 조사 자르기, 단어·숫자 경계에서 잘린 구간 버리기, 문맥 규칙(숫자 없는 주소 정리, 장소·일반명사 학교명 버리기, 짧게 끊긴 이름·학교명 넓히기). 규칙과 예문 결과는 `model-handoff.md` 3-4절·5절과 같다.

## 2. NER 연결에 필요한 작업

1. 모델 파일을 Git 밖에서 받아 `extension/public/models/`에 둔다. 전달 모델의 목록과 라벨은 `06-model-handoff.md`를 따른다.
2. offscreen 모델 요청은 문장 단위로 실행하고 WordPiece 결과를 원문 UTF-16 구간으로 복원한 뒤 후처리를 적용한다.
3. 모델 오류는 fail-open으로 기존 L1·규칙 L2 결과를 유지한다.
4. 지원 사이트에서 모델 로딩, 일반화 메뉴, 지연, 외부 네트워크 요청 0건을 확인한다.

모델 파일은 Git에서 제외되므로 모델이 없는 checkout에서는 규칙 기반 탐지만 동작한다. 모델을 받은 환경에서는 아래 절차로 시험한다.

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
| 1 | 승인된 로컬 모델·런타임 전달 및 Git 추적 제외 | 구현 완료 |
| 2 | offscreen 실행과 background 중계 구현 | 구현 완료 |
| 3 | NER 구간·일반화 타입 연결 | 구현 완료. 지원 사이트 성능·네트워크 확인은 남음 |
| 4 | 최종 모델 교체와 후처리(직장명 제외·생년월일 조사·경계·문맥 규칙·구간 넓히기) | 구현 완료. `model-handoff.md` 5절 예문은 파이썬 참고 구현과 같은 결과 |
