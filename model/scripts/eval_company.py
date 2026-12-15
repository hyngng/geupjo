import argparse, os
import numpy as np
import pandas as pd
import onnxruntime as ort
from transformers import AutoTokenizer, AutoConfig
from company_common import load, save
from pathlib import Path
def detect_pii(text):
    inputs = tokenizer(
        text,
        return_tensors="np",
        return_offsets_mapping=True,
        truncation=True,
        max_length=128
    )

    offsets = inputs.pop("offset_mapping")[0]

    onnx_inputs = {
        item.name: inputs[item.name].astype(np.int64)
        for item in session.get_inputs()
    }

    logits = session.run(None, onnx_inputs)[0][0]

    exp = np.exp(logits - np.max(logits, axis=-1, keepdims=True))
    probs = exp / exp.sum(axis=-1, keepdims=True)
    predictions = np.argmax(probs, axis=-1)

    results = []
    current = None

    for i, (start, end) in enumerate(offsets):
        start, end = int(start), int(end)

        if start == end:
            continue

        label = config.id2label[int(predictions[i])]
        score = float(probs[i][predictions[i]])

        if label == "O":
            if current:
                results.append(current)
                current = None
            continue

        prefix, entity_type = label.split("-", 1)

        if (
            prefix == "B"
            or current is None
            or current["type"] != entity_type
        ):
            if current:
                results.append(current)

            current = {
                "type": entity_type,
                "start": start,
                "end": end,
                "scores": [score]
            }
        else:
            current["end"] = end
            current["scores"].append(score)

    if current:
        results.append(current)

    for result in results:
        result["text"] = text[result["start"]:result["end"]]
        result["confidence"] = float(
            np.mean(result.pop("scores"))
        )

    return results


def calculate_metrics(tp, fp, fn):

    precision = tp / (tp + fp) if tp + fp else 0
    recall = tp / (tp + fn) if tp + fn else 0

    f1 = (
        2 * precision * recall / (precision + recall)
        if precision + recall else 0
    )

    return {
        "precision": round(precision * 100, 2),
        "recall": round(recall * 100, 2),
        "f1": round(f1 * 100, 2)
    }
def main():
    global tokenizer, config, session
    p=argparse.ArgumentParser()
    for k in ('model','eval','categories','output-dir'): p.add_argument('--'+k,required=True)
    p.add_argument('--onnx-file',default='model.onnx')
    a=p.parse_args(); tokenizer=AutoTokenizer.from_pretrained(a.model,local_files_only=True); config=AutoConfig.from_pretrained(a.model,local_files_only=True)
    session=ort.InferenceSession(os.path.join(a.model,a.onnx_file),providers=['CPUExecutionProvider'])
    company_eval_data=load(a.eval); eval_categories=load(a.categories)
    SAVE_DIR=a.output_dir; Path(SAVE_DIR).mkdir(parents=True,exist_ok=True)
    from tqdm.auto import tqdm

    eval_results = []

    for item in tqdm(
        company_eval_data,
        desc="ONNX 모델 성능 평가"
    ):

        sentence = item["sentence"]

        # 정답 직장명 위치
        gold = {
            (pii["begin"], pii["end"])
            for pii in item["PII_set"]
            if pii["label"] == "OG_WORKPLACE"
        }

        # 모델 탐지 결과
        detections = detect_pii(sentence)

        predicted = {
            (int(det["start"]), int(det["end"]))
            for det in detections
            if det["type"].upper() == "COMPANY"
        }

        tp = len(gold & predicted)
        fp = len(predicted - gold)
        fn = len(gold - predicted)

        eval_results.append({
            "sent_idx": item["sent_idx"],
            "category": eval_categories[item["sent_idx"]],
            "sentence": sentence,
            "gold": [
                sentence[s:e] for s, e in sorted(gold)
            ],
            "predicted": [
                sentence[s:e] for s, e in sorted(predicted)
            ],
            "gold_spans": sorted(gold),
            "predicted_spans": sorted(predicted),
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "correct": gold == predicted,
            "is_negative": len(gold) == 0
        })

    print("평가 완료:", len(eval_results))
    import pandas as pd

    result_df = pd.DataFrame(eval_results)

    tp = int(result_df["tp"].sum())
    fp = int(result_df["fp"].sum())
    fn = int(result_df["fn"].sum())

    metrics = calculate_metrics(tp, fp, fn)

    sentence_accuracy = (
        result_df["correct"].mean() * 100
    )

    negative_df = result_df[
        result_df["is_negative"]
    ]

    false_positive_rate = (
        (negative_df["fp"] > 0).mean() * 100
    )

    print("===== 기존 ONNX 모델 성능 =====")
    print("전체 평가 문장:", len(result_df))
    print("TP:", tp)
    print("FP:", fp)
    print("FN:", fn)

    print("\nPrecision:", metrics["precision"], "%")
    print("Recall:", metrics["recall"], "%")
    print("F1-score:", metrics["f1"], "%")

    print("Sentence Accuracy:",
          round(sentence_accuracy, 2), "%")

    print("False Positive Rate:",
          round(false_positive_rate, 2), "%")
    category_results = []

    for category, group in result_df.groupby(
        "category", sort=False
    ):

        tp = int(group["tp"].sum())
        fp = int(group["fp"].sum())
        fn = int(group["fn"].sum())

        m = calculate_metrics(tp, fp, fn)

        category_results.append({
            "평가 유형": category,
            "문장 수": len(group),
            "TP": tp,
            "FP": fp,
            "FN": fn,
            "Precision(%)": (
                m["precision"] if tp + fp else None
            ),
            "Recall(%)": (
                m["recall"] if tp + fn else None
            ),
            "F1(%)": (
                m["f1"] if tp + fn else None
            ),
            "문장 정확도(%)": round(
                group["correct"].mean() * 100, 2
            )
        })

    category_result_df = pd.DataFrame(
        category_results
    )

    print(category_result_df.to_string(index=False))
    baseline_summary = {
        "model": a.model,
        "evaluation_dataset": a.eval,
        "evaluation_method": "exact_span",
        "total_sentences": len(result_df),
        "positive_sentences": int((~result_df["is_negative"]).sum()),
        "negative_sentences": int(result_df["is_negative"].sum()),
        "tp": int(result_df["tp"].sum()),
        "fp": int(result_df["fp"].sum()),
        "fn": int(result_df["fn"].sum()),
        "precision": metrics["precision"],
        "recall": metrics["recall"],
        "f1": metrics["f1"],
        "sentence_accuracy": round(sentence_accuracy, 2),
        "false_positive_rate": round(false_positive_rate, 2)
    }

    baseline_path = os.path.join(
        SAVE_DIR,
        "company_baseline_metrics.json"
    )

    with open(baseline_path, "w", encoding="utf-8") as f:
        json.dump(
            baseline_summary,
            f,
            ensure_ascii=False,
            indent=2
        )

    print("기존 모델 성능 저장 완료!")
    print(json.dumps(
        baseline_summary,
        ensure_ascii=False,
        indent=2
    ))
    # 유형별 성능
    category_result_df.to_csv(
        os.path.join(
            SAVE_DIR,
            "company_baseline_by_category.csv"
        ),
        index=False,
        encoding="utf-8-sig"
    )

    # 전체 문장별 탐지 결과
    result_df.to_csv(
        os.path.join(
            SAVE_DIR,
            "company_baseline_predictions.csv"
        ),
        index=False,
        encoding="utf-8-sig"
    )

    # 오탐지 사례
    result_df[result_df["fp"] > 0].to_csv(
        os.path.join(
            SAVE_DIR,
            "company_baseline_false_positives.csv"
        ),
        index=False,
        encoding="utf-8-sig"
    )

    # 미탐지 사례
    result_df[result_df["fn"] > 0].to_csv(
        os.path.join(
            SAVE_DIR,
            "company_baseline_false_negatives.csv"
        ),
        index=False,
        encoding="utf-8-sig"
    )

    print("유형별 성능 저장 완료")
    print("전체 탐지 결과 저장 완료")
    print("오탐지 사례 저장 완료")
    print("미탐지 사례 저장 완료")

if __name__=="__main__": main()
