# 모델 파트 README 작성

- `model/README.md`가 제목 한 줄뿐이어서, 최종 모델 요약, 폴더 구성, 처리 흐름(데이터 준비 → 학습·변환 → 참고 추론·후처리 → 평가), 실행 명령, 환경, 지킬 것, 더 읽을 문서를 정리했다.
- 최종 모델 경로에 쓰인 스크립트만 설명하고, 개발 중 평가 세트(v1~v5), 채택하지 않은 실험, 차수별 중간 기록은 넣지 않았다. 수치와 규칙은 `model-metrics.md`, `model-handoff.md`를 가리킨다.
- `main`에 병합되지 않았던 `training-08-web-final.md`(최종 웹 평가 세트로 차수별 결과 정리)와 `docs/README.md` 목록 항목을 함께 반영했다.
- 건드린 파일: `model/README.md`, `docs/training-08-web-final.md`, `docs/README.md`, `docs/work-log/README.md`.
- 검증: 모든 `model/scripts/*.py` 문법 검사 통과, `python model/scripts/postprocess.py` 자체 테스트 `ok`. 저장소의 `web_test_final.jsonl`(LF 기준) md5가 문서 값 `375eec50…`과 같음을 확인했다.
