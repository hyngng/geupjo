# 모델 문서 정합성 정리와 평가 파일 ignore

- `docs/model-handoff.md`
  - 6절이 저장소에 없는 `progress-summary.md`에 결과를 반영하겠다고 적혀 있어, 제목을 "확장 안 성능 기준"으로 바꾸고 측정 결과 위치(`06-model-handoff.md` 4-1절)를 가리키게 했다.
  - 1절의 `ref_infer.py` 줄 수 표기("약 150줄")가 실제와 달라 뺐다.
- `docs/README.md`: 문서 지도에 빠져 있던 `training-company.md`를 추가했다.
- `.gitignore`: `model/eval/web_test/`에서 `README.md`와 `web_test_final.jsonl`만 추적하고, 개발용 세트(v1~v5)·Gemini 원본·점검 결과는 무시한다. Gemini 원본에는 실존 인물 이름과 생일이 섞여 있어 실수로 커밋되지 않게 막았다.
- 건드린 파일: `docs/model-handoff.md`, `docs/README.md`, `.gitignore`, `docs/work-log/README.md`.
- 검증: `git status`에서 `model/eval/` 아래 미추적 파일이 사라지고 추적 파일 2개는 유지됨, `git check-ignore`로 최종 세트는 추적·Gemini 원본은 무시됨을 확인. 추적 문서에서 `progress-summary.md` 참조 0건.
