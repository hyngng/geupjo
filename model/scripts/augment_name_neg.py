"""이름 반례 증강 데이터 생성.

목적: 직함·일반 단어를 이름으로 잡는 헛경고를 줄인다. 이름을 덜 잡게 되지 않도록 양성도 함께 넣는다.
  - 반례: 직함·계급·종교 역할("중대장님이", "집사님은"), 성으로 쓰이는 글자로 시작하는 일반 명사("박봉", "송금")
  - 양성: 직함 앞의 이름("윤서준 중대장님", 구간은 이름만), 이름만 부르는 말("민서야"), 문장 맨 앞의 이름
단어 목록과 규칙은 name_words.py 참고. 학습용(train) 단어만 쓴다.

출력: model/data/out/aug_name_neg.jsonl (aug_birth.jsonl과 같은 형식)
실행: python model/scripts/augment_name_neg.py [--seed 11]
"""
import argparse, json, random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import name_words as nw

NEG_TITLE_T = [
    "{t}님이 찾으세요.", "아까 {t:이/가} 전화했어.", "{t:은/는} 오늘 안 나오신대.", "우리 {t}님 진짜 좋으셔.",
    "{t}님한테 보고 드렸어요.", "{t:이/가} 회의 잡으래.", "{t}님 오시면 알려 줘.", "새로 온 {t:이/가} 엄청 꼼꼼해.",
    "{t}님 말씀이 맞아요.", "{t:이/가} 그러는데 내일 쉰대.",
]
NEG_WORD_T = [
    "{w:은/는} 좀 그렇더라.", "{w} 얘기 들었어?", "{w:이/가} 제일 문제야.", "{w} 때문에 정신없었어.",
    "{w:은/는} 다음에 하자.", "{w} 생각만 하면 웃겨.", "어제 {w} 건 어떻게 됐어?", "{w:이/가} 이렇게 중요할 줄 몰랐네.",
    "{w}, 그거 진짜야?", "{w:을/를} 깜빡했어.",
]
POS_TITLE_T = [
    "{n} {t}님이 찾으세요.", "아까 {n} {t:이/가} 전화했어.", "{n} {t}님한테 보고 드렸어요.", "{n} {t}님 말씀이 맞아요.",
]
POS_GIVEN_T = ["{g:아/야}, 밥 먹었어?", "{g:아/야} 이거 봐.", "{g} 씨, 잠깐 얘기 좀 해요.", "{g}님 오늘 오세요?"]
POS_FULL_T = ["{n:은/는} 오늘 연차래.", "{n:이/가} 회의 잡으래.", "{n}, 그거 진짜야?", "{n:이/가} 그러는데 내일 쉰대."]


def make_name(rng):
    while True:
        a, b = rng.choice(nw.GIVEN_A), rng.choice(nw.GIVEN_B)
        if a != b:
            return rng.choice(nw.SURNAMES) + a + b


def build(template, title=None, word=None, name=None, given=None):
    text = template
    if title:
        text, _ = nw.fill(text, "t", title)
        text = text.replace("님님", "님")   # "스님님" 방지
    if word:
        text, _ = nw.fill(text, "w", word)
    spans = []
    for key, val in (("n", name), ("g", given)):
        if val:
            text, start = nw.fill(text, key, val)
            spans.append({"start": start, "end": start + len(val), "type": "NAME"})
    for s in spans:
        assert text[s["start"]:s["end"]] in (name, given)
    return {"text": text, "spans": spans}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--neg-title", type=int, default=120)
    ap.add_argument("--neg-word", type=int, default=180)
    ap.add_argument("--pos-title", type=int, default=60)
    ap.add_argument("--pos-given", type=int, default=40)
    ap.add_argument("--pos-full", type=int, default=20)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    titles, words = nw.words_for("train")

    out = ROOT / "data" / "out"
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "aug_address.jsonl", "name_trap_eval.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    plan = [
        ("neg_title", a.neg_title, lambda: build(rng.choice(NEG_TITLE_T), title=rng.choice(titles))),
        ("neg_word", a.neg_word, lambda: build(rng.choice(NEG_WORD_T), word=rng.choice(words))),
        ("pos_title", a.pos_title, lambda: build(rng.choice(POS_TITLE_T), title=rng.choice(titles), name=make_name(rng))),
        ("pos_given", a.pos_given, lambda: build(rng.choice(POS_GIVEN_T), given=make_name(rng)[1:])),
        ("pos_full", a.pos_full, lambda: build(rng.choice(POS_FULL_T), name=make_name(rng))),
    ]
    rows, stat = [], {}
    for kind, n, make in plan:
        got, tries = 0, 0
        while got < n and tries < n * 50:
            tries += 1
            r = make()
            if r["text"] in seen:
                continue
            seen.add(r["text"]); rows.append(r); got += 1
        stat[kind] = got
    rng.shuffle(rows)
    path = out / "aug_name_neg.jsonl"
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"저장: {path}  전체 {len(rows)}문장 (학습용 직함 {len(titles)}개, 단어 {len(words)}개)")
    for k, v in stat.items():
        print(f"  {k}: {v}")
    for r in rows[:12]:
        print("  ", r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
