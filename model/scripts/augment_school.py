"""학교명 증강 데이터 생성.

목적: 3차 모델이 valid에서 놓친 학교명(13개 중 9개가 "고대", "연대", "카이스트" 같은 대학 별칭)과
      처음 보는 학교 이름을 잡게 한다. 놓친 학교의 절반 이상을 직장명으로 잡고 있어, 직장명을 출력에서
      버리기 전에 학교명으로 바로잡아야 한다.
  - 양성: 다니는·졸업한·입학한 맥락의 학교명 (정식 이름, 줄인 이름, 별칭)
  - 반례: 학교가 장소로만 쓰인 문장("OO초등학교 앞에서 만나"), 학교 일반 명사("대학교 때 친구"),
          별칭과 같은 일반 단어("고대 로마", "연대 책임")
  KDPII도 장소로 쓰인 학교는 표시하지 않았다 (valid의 "동신초등학교 앞에 주차"는 정답 없음).

이름: school_names.json의 train만 쓴다 (extract_school_names.py).
정답 구간: 학교 이름만 (조사 제외).

출력: model/data/out/aug_school.jsonl (aug_birth.jsonl과 같은 형식)
실행: python model/scripts/augment_school.py [--seed 13]

별칭 보강판 (2026-12-15, 5차 결과 반영):
  5차 모델은 valid의 "고대"(3), "연대", "홍대"를 학습에 넣었는데도 놓쳤다. 놓친 문장은
  "고대 경영 갔거든", "고대 분위기", "연대 보내놨더니", "홍대 시디과"처럼 학과·짧은 맥락이 붙은 꼴이고,
  별칭 양성은 이름마다 4문장 정도뿐이었다. 그래서 학과·짧은 맥락 문장 틀(NICK_T)로 별칭 양성을 더한다.
  자주 쓰는 별칭(NICK_FOCUS)은 두 배로 뽑는다. 반례("고대 로마", "홍대입구역")는 그대로 둔다.
  python model/scripts/augment_school.py --nick-ctx 150 --out aug_school_v2.jsonl
  (기본값으로 실행하면 5차에 쓴 aug_school.jsonl과 같은 파일이 나온다)
"""
import argparse, json, random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import name_words as nw   # fill(): 받침에 맞춘 조사

POS_T = [
    "저 {x} 다녀요.", "{x} 졸업했어.", "우리 애가 {x}에 입학했어요.", "{x} 3학년이에요.", "동생이 {x}에 합격했대.",
    "{x} 동창회 간다.", "{x} 나온 친구가 있는데 소개해 줄까?", "올해 {x:으로/로} 전학 갔어.", "{x} 재학 중입니다.",
    "{x} 다니는 사촌이 있어.", "아들이 {x} 2학년인데 공부를 안 해요.", "{x} 졸업하고 바로 취업했어.",
]
PLACE_T = ["{x} 앞에서 만나.", "{x} 사거리에서 좌회전하세요.", "{x} 근처에 주차했어.", "{x} 맞은편 카페 어때?"]
GENERIC = [
    "대학교 때 친구야.", "고등학교 시절이 그립다.", "초등학교 동창 모임 있대.", "중학교 때 담임 선생님 만났어.",
    "대학 입학식 언제야?", "학교 끝나고 학원 가.", "대학원 갈지 고민이야.", "학과 사무실에 서류 냈어.",
    "고등학생 때 사진 찾았어.", "대학 동기들이랑 여행 가.",
]
NICK_T = [
    "{x} 경영 갔대.", "{x} 컴공 다녀.", "{x} 분위기 좋더라.", "{x} 가고 싶어.", "{x:이/가} 목표야.",
    "아들 {x} 보냈어.", "{x} 붙었대!", "{x} 다니다 휴학했어.", "{x} 동아리 들었어.", "{x} 법대 나왔대.",
    "{x:은/는} 선배들이 잘 챙겨 준대.", "{x} 국문과 졸업했어.", "{x} 의대 다니는 형이 있어.", "{x} 공대 수업 빡세대.",
    "{x} 체육교육과 출신이야.", "{x}생이라고 자랑하더라.",
]
NICK_FOCUS = ["고대", "연대", "홍대", "이대", "건대", "외대", "카이스트", "한예종"]

AMBIG = [
    "고대 로마 역사 다큐 봤어.", "고대 문명에 관심 많아.", "연대 책임은 좀 억울하다.", "연대 보증은 절대 서지 마.",
    "이대로 괜찮을까?", "건대입구역에서 내려.", "외대앞역 근처야.", "홍대입구역 2번 출구야.",
]


def build(template, name, positive):
    text, start = nw.fill(template, "x", name)
    spans = [{"start": start, "end": start + len(name), "type": "SCHOOL"}] if positive else []
    if positive:
        assert text[start:start + len(name)] == name
    return {"text": text, "spans": spans}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--nick-ctx", type=int, default=0, help="학과·짧은 맥락 별칭 양성 수 (별칭 보강판: 150)")
    ap.add_argument("--out", default="aug_school.jsonl")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    d = json.loads((ROOT / "data" / "school" / "school_names.json").read_text(encoding="utf-8"))
    T = {k: d[k]["train"] for k in d}

    out = ROOT / "data" / "out"
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "aug_address.jsonl", "school_trap_eval.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    plan = [
        ("k12_full", 100, lambda: build(rng.choice(POS_T), rng.choice(T["k12_full"]), True)),
        ("k12_short", 120, lambda: build(rng.choice(POS_T), rng.choice(T["k12_short"]), True)),
        ("univ_full", 80, lambda: build(rng.choice(POS_T), rng.choice(T["univ_full"]), True)),
        ("univ_short", 120, lambda: build(rng.choice(POS_T), rng.choice(T["univ_short"]), True)),
        ("nick", 100, lambda: build(rng.choice(POS_T), rng.choice(T["nick"]), True)),
        ("neg_place", 60, lambda: build(rng.choice(PLACE_T), rng.choice(T["k12_full"] + T["k12_short"]), False)),
        ("neg_generic", 10, None),
        ("neg_ambig", 8, None),
    ]
    if a.nick_ctx:
        # 60%는 자주 쓰는 별칭(NICK_FOCUS)을 돌아가며 고르고(이름마다 10개 이상), 나머지는 별칭 전체에서 고른다
        focus = [n for n in NICK_FOCUS if n in T["nick"]]
        n_focus = int(a.nick_ctx * 0.6)
        state = {"i": 0}

        def nick_name():
            i = state["i"]
            return focus[i % len(focus)] if i < n_focus else rng.choice(T["nick"])

        def make_nick():
            r = build(rng.choice(NICK_T), nick_name(), True)
            return r
        plan.append(("nick_ctx", a.nick_ctx, make_nick))
    rows, stat = [], {}
    for kind, n, make in plan:
        if kind == "neg_generic":
            new = [{"text": t, "spans": []} for t in GENERIC if t not in seen]
        elif kind == "neg_ambig":
            new = [{"text": t, "spans": []} for t in AMBIG if t not in seen]
        else:
            new, tries = [], 0
            while len(new) < n and tries < n * 50:
                tries += 1
                r = make()
                if r["text"] in seen:
                    continue
                seen.add(r["text"]); new.append(r)
                if kind == "nick_ctx":
                    state["i"] += 1
        rows += new; stat[kind] = len(new)
    rng.shuffle(rows)
    path = out / a.out
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"저장: {path}  전체 {len(rows)}문장 (양성 {sum(1 for r in rows if r['spans'])})")
    for k, v in stat.items():
        print(f"  {k}: {v}")
    for r in rows[:12]:
        print("  ", r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
