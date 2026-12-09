"""KDPII -> L2 학습용 변환.

1) to_spans: KDPII 문장에서 L2 5개 항목의 글자 구간만 뽑는다.
2) align_bio: 토크나이저의 글자 위치(offsets)에 맞춰 B/I/O 라벨을 붙인다.
3) 검증: 라벨을 글자 구간으로 되돌려 원본과 비교한다.

실행: python model/scripts/convert_bio.py   (model/data/*.json -> model/data/out/*.jsonl)
"""
import json, re, sys
from pathlib import Path

LABEL_MAP = {
    "PS_NAME": "NAME",
    "LC_ADDRESS": "ADDRESS",
    "OGG_EDUCATION": "SCHOOL",
    "OG_WORKPLACE": "COMPANY",
    "DT_BIRTH": "BIRTH",
}
LABELS = ["O"] + [f"{p}-{t}" for t in LABEL_MAP.values() for p in ("B", "I")]


def is_detailed_address(form: str) -> bool:
    # 근사 기준: 숫자가 있으면 상세 주소, 없으면 넓은 지명(제외). 직접 확인 필요.
    return bool(re.search(r"\d", form))


def iter_rows(obj):
    if isinstance(obj, list):
        for x in obj:
            yield from iter_rows(x)
    elif isinstance(obj, dict):
        if "PII_set" in obj:
            yield obj
        else:
            for v in obj.values():
                yield from iter_rows(v)


def to_spans(row):
    text = row["sentence"]
    pii = row["PII_set"] if isinstance(row["PII_set"], list) else []
    spans = []
    for p in pii:
        t = LABEL_MAP.get(p.get("label"))
        if not t:
            continue
        if t == "ADDRESS" and not is_detailed_address(p["form"]):
            continue
        b, e = p["begin"], p["end"]
        if text[b:e] != p["form"]:
            raise ValueError(f"위치 불일치: {text!r} {p}")
        # 앞뒤 공백 제거 (KDPII 정답에 공백이 섞인 경우가 있음)
        while b < e and text[b].isspace():
            b += 1
        while e > b and text[e - 1].isspace():
            e -= 1
        if b == e:
            continue
        spans.append({"start": b, "end": e, "type": t})
    spans.sort(key=lambda s: s["start"])
    return spans


def align_bio(offsets, spans):
    """offsets: 토큰별 (시작, 끝) 글자 위치. 특수 토큰은 (0, 0)."""
    labels = []
    prev = None
    for s, e in offsets:
        if s == e:
            labels.append("O"); prev = None; continue
        hit = next((sp for sp in spans if s < sp["end"] and e > sp["start"]), None)
        if hit is None:
            labels.append("O"); prev = None
        elif prev is hit:
            labels.append(f"I-{hit['type']}")
        else:
            labels.append(f"B-{hit['type']}"); prev = hit
    return labels


def labels_to_spans(offsets, labels):
    out, cur = [], None
    for (s, e), lab in zip(offsets, labels):
        if lab == "O":
            cur = None
        elif lab.startswith("B-") or cur is None or cur["type"] != lab[2:]:
            cur = {"start": s, "end": e, "type": lab[2:]}; out.append(cur)
        else:
            cur["end"] = e
    return out


def self_test():
    # 글자 단위 가짜 토크나이저로 라벨 변환이 되돌려지는지 확인
    text = "저는 한빛고를 졸업했어요"
    spans = [{"start": 3, "end": 6, "type": "SCHOOL"}]
    offsets = [(i, i + 1) for i, c in enumerate(text) if c != " "]
    labels = align_bio(offsets, spans)
    assert labels[2:5] == ["B-SCHOOL", "I-SCHOOL", "I-SCHOOL"], labels
    back = labels_to_spans(offsets, labels)
    assert [(b["start"], b["end"], b["type"]) for b in back] == [(3, 6, "SCHOOL")], back


def main():
    self_test()
    data = Path(__file__).resolve().parents[1] / "data"
    out = data / "out"; out.mkdir(exist_ok=True)
    for name in ("train", "valid", "test"):
        rows = list(iter_rows(json.load(open(data / f"{name}.json", encoding="utf-8"))))
        counts = {}
        with open(out / f"{name}.jsonl", "w", encoding="utf-8") as f:
            for r in rows:
                sp = to_spans(r)
                for s in sp:
                    counts[s["type"]] = counts.get(s["type"], 0) + 1
                f.write(json.dumps({"text": r["sentence"], "spans": sp}, ensure_ascii=False) + "\n")
        print(name, len(rows), "문장", counts)


if __name__ == "__main__":
    sys.exit(main())
