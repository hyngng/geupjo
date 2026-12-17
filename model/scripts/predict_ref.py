"""우리 ONNX 모델로 예측 파일 만들기 (score_spans.py 입력용).

실행: python model/scripts/predict_ref.py <모델 폴더(model.onnx, tokenizer.json)> <정답 jsonl> --out pred.jsonl
  - 한 문장씩 넣고 후처리(refine)까지 한 결과를 저장한다. (확장 프로그램과 같은 방식)
  - 정답 파일에 id가 없으면(KDPII test 등) 줄 번호를 id로 쓴다.
  - --no-context: 12-17 문맥 규칙 전 후처리로 비교할 때. --raw: 후처리 전체를 끈다.
"""
import argparse, json
from ref_infer import Model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model_dir")
    ap.add_argument("gold")
    ap.add_argument("--out", required=True)
    ap.add_argument("--raw", action="store_true", help="후처리 없이 저장")
    ap.add_argument("--no-context", action="store_true", help="문맥 규칙(구간 넓히기 포함) 없이 기본 후처리만")
    a = ap.parse_args()
    if a.no_context:
        import ref_infer
        ref_infer.context_rules = lambda text, spans: spans
    m = Model(a.model_dir)
    n = 0
    with open(a.gold, encoding="utf-8") as fi, open(a.out, "w", encoding="utf-8", newline="\n") as fo:
        for i, line in enumerate(fi):
            if not line.strip():
                continue
            r = json.loads(line)
            spans = [{"start": s["start"], "end": s["end"], "type": s["type"]} for s in m.predict(r["text"], raw=a.raw)]
            fo.write(json.dumps({"id": r.get("id", i), "spans": spans}, ensure_ascii=False) + "\n")
            n += 1
    print(f"{n}문장 예측 -> {a.out}")


if __name__ == "__main__":
    main()
