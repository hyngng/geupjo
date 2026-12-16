# 보고서 첨부용 아키텍처 다이어그램 모음

## 바꾼 것

- `docs/09-architecture-diagrams.md`에 C4 Context·Container·Component·Dynamic·Deployment, Sequence 2종, Flowchart 4종, State, Class, ER 다이어그램을 추가했다.
- `docs/README.md` 문서 지도에 `09-architecture-diagrams.md`를 등록했다.

## 왜

- 보고서에 첨부할 수 있도록 시스템 경계, 컨테이너 구성, 입력·전송 흐름, 실패 정책, 저장 데이터, 파일 검사, 모델 전달 경로, 요구사항 구현 매핑을 한 문서에서 볼 수 있게 정리했다.

## 검증

- 코드·문서(`01`~`08`, `site-survey.md`, `model-plan.md`, `work-log/`)와 `extension/`·`model/` 파일 목록을 대조해 작성했다.
- Mermaid CLI 렌더링은 이 환경에 설치되어 있지 않아 실행하지 않았다.

## 남은 일

- 보고서 도구에서 렌더링해 C4 레이아웃과 한글 폰트 표시를 확인한다.
