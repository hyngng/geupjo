"""학교명 함정 평가 세트 생성 (평가 전용, 학습에 쓰지 않음).

목적: 학교명 증강(augment_school.py)이 처음 보는 학교 이름에서도 학교명을 잡는지,
      장소로 쓰인 학교나 별칭과 같은 일반 단어는 잡지 않는지 확인한다.
  - 이름: school_names.json의 holdout(학습에 쓰지 않은 10%)과 평가용 별칭만 쓴다.
  - 문장 틀: 증강과 다른 틀을 쓴다 (실행 때 검사).

kind 종류
  pos_k12_full    초·중·고 정식 이름 ("도원중학교")
  pos_k12_short   초·중·고 줄인 이름 ("삼랑진고")
  pos_univ_full   대학 정식 이름 ("동의대학교")
  pos_univ_short  대학 줄인 이름 ("우송대")
  pos_nick        대학 별칭 ("숙대", "포스텍")
  neg_place       장소로만 쓰인 학교 ("천안월봉중학교 정문 앞 카페") -> 잡지 않아야 함 (KDPII도 표시하지 않음)
  neg_generic     학교 일반 명사 ("중학교 때 사진") -> 잡지 않아야 함
  neg_ambig       별칭과 같은 일반 단어 ("고대 그리스", "연대 서명") -> 잡지 않아야 함

출력: model/data/out/school_trap_eval.jsonl
실행: python model/scripts/augment_school.py 다음에 python model/scripts/make_school_trap_eval.py [--seed 71]

고정 (2026-12-15): seed 71, 102문장, md5 04b34e85b50dbba093bba8a0362e866c (증강 seed 13 기준).
  결과를 본 뒤 문장이나 정답을 바꾸지 않는다. 학교 목록이나 증강을 바꾸면 이 파일도 달라지므로 해시로 확인한다.
"""
import argparse, json, random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import augment_school as aug

POS_T = ["나 {x} 붙었어!", "{x} 출신이라던데.", "딸이 {x} 1학년이에요.", "{x}에서 공부하고 있어요.", "작년에 {x:을/를} 졸업했습니다."]
PLACE_T = ["{x} 정문 앞 카페 알아?", "{x} 옆 편의점에 있어.", "{x} 버스정류장에서 내려."]
GENERIC = ["중학교 때 사진 봤어.", "고등학교 입시 설명회 갔다 왔어.", "대학교 기숙사 신청했어?", "초등학교 운동회 날이야.",
           "대학 시절 얘기 좀 해 줘.", "학교 앞 분식집 그리워.", "전문대 갈지 고민 중이래.", "대학 원서 접수 언제까지야?",
           "학과 선배가 연락했어.", "고3 때가 제일 힘들었어."]
AMBIG = ["고대 그리스 신화 좋아해.", "고대 이집트 전시 보러 가자.", "연대 서명에 참여했어.", "노동자들과 연대하자는 글이야.",
         "이대로 끝내긴 아쉽다.", "홍대 거리에서 버스킹 봤어.", "건대 맛집 거리 가 봤어?", "외대앞역에서 갈아타."]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=71)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    for t in POS_T + PLACE_T:
        assert t not in aug.POS_T + aug.PLACE_T, t
    for t in GENERIC + AMBIG:
        assert t not in aug.GENERIC + aug.AMBIG, t

    d = json.loads((ROOT / "data" / "school" / "school_names.json").read_text(encoding="utf-8"))
    H = {k: d[k]["holdout"] for k in d}
    out = ROOT / "data" / "out"
    assert (out / "aug_school.jsonl").exists(), "augment_school.py를 먼저 실행하세요"
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "aug_address.jsonl", "aug_school.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    def gen(kind, n, temps, names, positive):
        rows, tries = [], 0
        while len(rows) < n and tries < n * 50:
            tries += 1
            r = aug.build(rng.choice(temps), rng.choice(names), positive)
            if r["text"] in seen:
                continue
            seen.add(r["text"]); r["kind"] = kind; rows.append(r)
        return rows

    rows = []
    rows += gen("pos_k12_full", 15, POS_T, H["k12_full"], True)
    rows += gen("pos_k12_short", 15, POS_T, H["k12_short"], True)
    rows += gen("pos_univ_full", 10, POS_T, H["univ_full"], True)
    rows += gen("pos_univ_short", 15, POS_T, H["univ_short"], True)
    rows += gen("pos_nick", 14, POS_T, H["nick"], True)
    rows += gen("neg_place", 15, PLACE_T, H["k12_full"] + H["k12_short"], False)
    rows += [{"text": t, "spans": [], "kind": "neg_generic"} for t in GENERIC if t not in seen]
    rows += [{"text": t, "spans": [], "kind": "neg_ambig"} for t in AMBIG if t not in seen]
    rng.shuffle(rows)
    path = out / "school_trap_eval.jsonl"
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    cnt = {}
    for r in rows:
        cnt[r["kind"]] = cnt.get(r["kind"], 0) + 1
    print(f"저장: {path}  전체 {len(rows)}문장")
    for k, v in cnt.items():
        print(f"  {k}: {v}")
    for r in rows[:10]:
        print("  ", r["kind"], r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
