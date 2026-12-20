# 모델 문서의 날짜 제거

- 문서 규칙("기준일·작성자는 쓰지 않는다, 날짜와 이력은 git이 맡는다")에 맞게 모델 문서의 날짜를 지웠다.
  - 첫머리의 "작성/측정/실행 YYYY-MM-DD." 문장: `model-plan`, `model-handoff`, `model-metrics`, `web-testset-guide`, `training-01`~`08`
  - 본문의 "12-17 추가", "12-09 팀 결정(기준)" 표기는 날짜만 빼고 규칙·결정 이름은 남겼다.
  - `web-testset-guide.md` 고정 기록 표의 날짜 열과 `model-plan.md` 부록 A 제목의 확인 날짜를 뺐다.
- 남긴 것: `training-company.md`의 "(2026-11-23 파일)". 문서 날짜가 아니라 사용한 공공데이터 파일의 버전이다.
- 측정 시점은 날짜 대신 모델 이름, 평가 세트 md5, 후처리 단계 이름으로 구분한다.
- 건드린 파일: 위 문서 12개, `docs/work-log/README.md`.
- 검증: 추적 중인 `docs/*.md`(work-log 제외)에서 날짜 형식 검색 결과가 위 한 곳뿐임을 확인했다.
