"""이름 함정 평가 세트 생성 (평가 전용, 학습에 쓰지 않음).

목적: 이름 반례 증강(augment_name_neg.py)이 처음 보는 직함·단어에서도 헛경고를 줄이는지,
      그러면서 이름은 계속 잡는지 확인한다.
  - 단어: name_words.py의 평가용(eval) 단어만 쓴다. 학습용 단어와 겹치지 않는다.
  - 문장 틀: 증강과 다른 틀을 쓴다.
  - 이름: 증강 파일에 나온 이름(성+이름, 이름만)은 쓰지 않는다. 그래서 증강을 먼저 만든 뒤 실행한다.

kind 종류
  neg_title   직함·역할만 있는 문장 ("소대장님이 부르셔") -> 잡지 않아야 함
  neg_word    성 글자로 시작하는 일반 명사 ("송금 확인했어?") -> 잡지 않아야 함
  pos_title   직함 앞의 이름 ("한도윤 소대장님", 구간은 이름만)
  pos_given   이름만 부르는 말 ("하윤아")
  pos_full    문장 맨 앞의 이름 ("한도윤은 어디 갔어?")

출력: model/data/out/name_trap_eval.jsonl
실행: python model/scripts/augment_name_neg.py 다음에 python model/scripts/make_name_trap_eval.py [--seed 53]

고정 (2026-12-10): seed 53, 120문장, md5 4f5cdc9fc89d14f3cd2ca928c6d14ec9 (증강 seed 11 기준).
  결과를 본 뒤 문장이나 정답을 바꾸지 않는다. 단어 목록이나 증강을 바꾸면 이 파일도 달라지므로 해시로 확인한다.
"""
import argparse, json, random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import name_words as nw
import augment_name_neg as aug

NEG_TITLE_T = ["{t}님이 부르셔.", "{t:은/는} 어디 가셨어?", "방금 {t}님 지나가셨어.", "{t:이/가} 내일 출장이래."]
NEG_WORD_T = ["{w} 확인했어?", "{w:은/는} 언제 끝나?", "요즘 {w:이/가} 너무 많아.", "{w} 말고 다른 거 없어?"]
POS_TITLE_T = ["{n} {t}님이 부르셔.", "방금 {n} {t}님 지나가셨어.", "{n} {t:이/가} 내일 출장이래."]
POS_GIVEN_T = ["{g:아/야}, 어디야?", "{g:아/야} 나 좀 도와줘.", "{g} 씨 자리에 계세요?"]
POS_FULL_T = ["{n:은/는} 어디 갔어?", "{n:이/가} 내일 출장이래.", "{n}, 확인했어?"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=53)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    titles, words = nw.words_for("eval")
    for t in NEG_TITLE_T + NEG_WORD_T + POS_TITLE_T + POS_GIVEN_T + POS_FULL_T:
        assert t not in aug.NEG_TITLE_T + aug.NEG_WORD_T + aug.POS_TITLE_T + aug.POS_GIVEN_T + aug.POS_FULL_T, t

    out = ROOT / "data" / "out"
    aug_path = out / "aug_name_neg.jsonl"
    assert aug_path.exists(), "augment_name_neg.py를 먼저 실행하세요 (증강에 나온 이름을 피하기 위해)"
    aug_rows = [json.loads(l) for l in open(aug_path, encoding="utf-8")]
    used_names = {r["text"][s["start"]:s["end"]] for r in aug_rows for s in r["spans"]}
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "aug_address.jsonl", "aug_name_neg.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    def new_name():
        while True:
            n = aug.make_name(rng)
            if n not in used_names and n[1:] not in used_names:
                return n

    plan = [
        ("neg_title", 30, lambda: aug.build(rng.choice(NEG_TITLE_T), title=rng.choice(titles))),
        ("neg_word", 40, lambda: aug.build(rng.choice(NEG_WORD_T), word=rng.choice(words))),
        ("pos_title", 20, lambda: aug.build(rng.choice(POS_TITLE_T), title=rng.choice(titles), name=new_name())),
        ("pos_given", 15, lambda: aug.build(rng.choice(POS_GIVEN_T), given=new_name()[1:])),
        ("pos_full", 15, lambda: aug.build(rng.choice(POS_FULL_T), name=new_name())),
    ]
    rows = []
    for kind, n, make in plan:
        got, tries = 0, 0
        while got < n and tries < n * 50:
            tries += 1
            r = make()
            if r["text"] in seen:
                continue
            seen.add(r["text"]); r["kind"] = kind; rows.append(r); got += 1
    rng.shuffle(rows)
    path = out / "name_trap_eval.jsonl"
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    cnt = {}
    for r in rows:
        cnt[r["kind"]] = cnt.get(r["kind"], 0) + 1
    print(f"저장: {path}  전체 {len(rows)}문장 (평가용 직함 {len(titles)}개, 단어 {len(words)}개)")
    for k, v in cnt.items():
        print(f"  {k}: {v}")
    for r in rows[:10]:
        print("  ", r["kind"], r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
