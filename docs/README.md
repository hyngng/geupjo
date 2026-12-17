# 개인정보 지킴이 — 개발 문서

브라우저 안에서 동작하는 크롬 확장이다. 웹페이지 입력과 첨부 파일에서 개인정보를 찾아 입력창 처리 선택지와 파일 경고를 제공한다. 원문과 탐지 값은 브라우저 밖으로 보내지 않는다.

## 문서 지도

| 파일 | 담당 | 내용 |
| --- | --- | --- |
| [`01-team-overview.md`](01-team-overview.md) | 전체 | 현재 상태, 설계 원칙, 발표 근거, 팀 공통 할 일 |
| [`02-team-workflow.md`](02-team-workflow.md) | 전체 | git 규칙, PR 체크리스트, 개발 환경 문제 해결 |
| [`03-client-architecture.md`](03-client-architecture.md) | 클라이언트 | 확장 구성, 권한·보안, 입력 중/전송 시 흐름, fail-open |
| [`04-client-implementation.md`](04-client-implementation.md) | 클라이언트 | 마스킹 입력 방식, 전송 가로채기, L1 엔진, 문제 해결 |
| [`05-client-ner-integration.md`](05-client-ner-integration.md) | 클라이언트 | NER 연결 구조, Step 6 확인, 실행 방법, 클라이언트 할 일 |
| [`06-model-handoff.md`](06-model-handoff.md) | 모델 | 변환 결과, 전달 규칙, 모델 할 일, 발표 대비 |
| [`07-animation.md`](07-animation.md) | 클라이언트 | 글자 전환·메뉴 애니메이션 규칙 (끼어들기·겹침·정리) |
| [`08-file-scan.md`](08-file-scan.md) | 클라이언트 | 파일 첨부 텍스트 감지 범위, 인코딩·상한, 결과 전달, 한계 |
| [`09-architecture-diagrams.md`](09-architecture-diagrams.md) | 전체 | 보고서 첨부용 C4·시퀀스·상태·클래스·ER·흐름 다이어그램 |
| [`10-client-spec.md`](10-client-spec.md) | 클라이언트 | 모델 제외 클라이언트 프로그램 명세(기능·인터페이스·실패 정책·한계·시행착오 부록) |
| [`model-plan.md`](model-plan.md) | 모델 | L2 모델 계획, 용어, 데이터·평가 기준 |
| [`training-01-baseline.md`](training-01-baseline.md) | 모델 | 1차 학습 결과, 라벨별 precision/recall |
| [`training-02-onnx-postprocess.md`](training-02-onnx-postprocess.md) | 모델 | ONNX int8 변환, 속도·정확도, 조사 후처리 |
| [`training-03-aug-compare.md`](training-03-aug-compare.md) | 모델 | 생년월일 증강 전후 비교 |
| [`training-04-address-aug.md`](training-04-address-aug.md) | 모델 | 3차 학습: 주소 증강 |
| [`training-05-name-neg.md`](training-05-name-neg.md) | 모델 | 4차 학습: 이름 반례 (채택 안 함) |
| [`training-06-school-aug.md`](training-06-school-aug.md) | 모델 | 5차 학습: 학교명 증강 |
| [`training-07-final.md`](training-07-final.md) | 모델 | 최종 모델 설정과 KDPII test 결과 |
| [`model-metrics.md`](model-metrics.md) | 모델 | 최종 모델 성능 지표 (웹 입력 평가 주 지표, KDPII, 혼동 행렬, 양자화) |
| [`web-testset-guide.md`](web-testset-guide.md) | 모델 | 웹 입력 평가 세트 작성 규칙과 고정 기록 |
| [`model-handoff.md`](model-handoff.md) | 모델 | 최종 모델 입출력·후처리 상세 명세, 기대 결과 예문 (확장 구현 기준) |
| [`site-survey.md`](site-survey.md) | 클라이언트 | 입력 요소·전송 트리거 판별 규칙 (**단일 출처**) |
| [`work-log/`](work-log/README.md) | 전체 | 작업 단위별 변경 내용과 이유, 검증 결과 |

## 읽는 순서

- **처음 보는 팀원:** `01` → `03` → 필요한 상세 문서
<<<<<<< HEAD
- **확장 코드를 만지는 사람:** `03` → `04` → `05` → 파일 첨부를 만질 때 `08`
- **모델을 학습·전달하는 사람:** `model-plan` → `training-01`~`03` → `06`
=======
- **확장 코드를 만지는 사람:** `03` → `04` → `05`
- **모델을 학습·전달하는 사람:** `model-plan` → `training-01`~`07` → `model-metrics` → `06` → `model-handoff`
- **최종 모델을 확장에 넣는 사람:** `06` → `model-handoff`
>>>>>>> 606274e (docs: 모델 성능 지표, 확장 전달 명세, 웹 평가 가이드 추가)
- **PR을 올리기 전:** `02`
- **최근에 무엇이 바뀌었는지:** `work-log/` 최신 번호부터

## 문서 관리 규칙

- 실제 개인정보, 토큰·API 키는 문서에도 쓰지 않는다. 예시는 가짜 값만 쓴다.
- **같은 사실은 한 문서에만 쓴다.** 다른 문서에서는 그 사실을 빼고, 필요하면 파일명을 한 번만 적는다.
- **기준일·작성자·원문 출처·진행 일지는 쓰지 않는다.** 날짜와 이력은 git이, 담당은 이슈가 맡는다.
- **작업 기록은 `docs/work-log/`에만 쓴다.** 파일명은 `NNN-주제.md`로 번호를 잇고, 날짜·작성자 없이 바꾼 내용과 이유만 남긴다. 확정된 규칙은 정본 문서에 두고 작업 기록에는 요약만 적는다.
- **"확인 필요"를 남기지 않는다.** 확인되지 않았으면 쓰지 않고, 확인했으면 사실로 쓴다.
- 각자 자기 담당 문서만 고친다. 다른 영역이 바뀌어야 하면 해당 담당에게 알린다.
