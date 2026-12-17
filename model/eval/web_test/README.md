# 웹 입력 평가 세트 (최종)

`web_test_final.jsonl`: 최종 모델의 주 지표를 낸 웹 입력 독립 평가 세트입니다. 문서에서는 "v6"(여섯 번째로 만든 세트)라고 부릅니다. 566문장, 정답 524개(이름 157, 상세 주소 195, 학교명 86, 생년월일 86, 직장명 69는 채점 제외). md5 `375eec50fc08dae06593f9e507ab5c09`.

- 작성 규칙, 표시 기준, 만든 과정과 알려진 한계: [docs/web-testset-guide.md](../../../docs/web-testset-guide.md)
- 결과: [docs/model-metrics.md](../../../docs/model-metrics.md) 0절 (최종 모델 재현율 95.2%, 정밀도 97.4%)
- 형식: 한 줄에 한 문장 `{"id", "text", "spans": [{"start", "end", "type"}], "kind", "situation", "author", "note"}`. 위치는 글자 단위 `[start, end)`.

다시 재기

```
python model/scripts/predict_ref.py <모델 폴더> model/eval/web_test/web_test_final.jsonl --out pred.jsonl
python model/scripts/score_spans.py model/eval/web_test/web_test_final.jsonl pred.jsonl
```

개발 과정에서 쓴 세트(v1~v5), Gemini 원본, 점검·생성 스크립트는 저장소에 올리지 않고 로컬에 보관합니다. Gemini 원본에는 실존 인물 이름과 생일이 섞여 있습니다. 각 세트의 md5는 가이드 문서 "고정 기록"에 있습니다.
