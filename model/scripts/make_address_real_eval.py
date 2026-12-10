"""처음 보는 실제 이름 주소 평가 세트 생성 (평가 전용, 학습에 쓰지 않음).

목적: 주소 증강 모델이 학습에서 본 적 없는 '실제' 아파트·도로·동 이름에서도 주소를 잡는지 확인한다.
  주소 함정 평가(make_address_trap_eval.py)는 지어낸 이름이라, 실제 이름의 다양한 모양
  (영문·숫자·띄어쓰기가 섞인 아파트 이름 등)에서의 실력은 따로 봐야 한다.

이름: names.json의 holdout(10%)만 쓴다. 학습(augment_address_v2.py)은 train(90%)만 쓴다.
  - 도로명은 "OO로"와 "OO로12번길"이 train/holdout에 나뉘어 들어갈 수 있어,
    숫자 앞 부분(기본 이름)이 train 쪽에도 있는 holdout 도로명은 뺀다.
  - 번호·동호수는 무작위 (실제 주소가 되지 않게).
문장 틀: 주소 함정 평가, 주소 증강 어느 쪽과도 겹치지 않는 새 틀 (실행 때 검사).
정답 표시: KDPII 방식 (지역명 제외, 도로명+번호와 건물이름+동호수·층호수는 별개 구간).

kind 종류
  pos_road    도로명+번호
  pos_lot     지번
  pos_apt     건물이름+동호수
  pos_full    도로명+번호, 건물이름+동호수 (2구간)
  pos_floor   도로명+번호, N층 M호 (2구간)
  neg_road    숫자 없는 실제 도로명 이야기 -> 잡지 않아야 함
  neg_apt     번호 없는 실제 아파트 이름 이야기 -> 잡지 않아야 함

출력: model/data/out/address_real_eval.jsonl
실행: python model/scripts/make_address_real_eval.py [--seed 31]

고정 (2026-12-10): seed 31, 130문장, md5 e929d04daa19809306f2eeb987bf4060.
  결과를 본 뒤 문장이나 정답을 바꾸지 않는다. (names.json이나 증강 파일이 바뀌면 다시 만들어지는 문장도 달라지므로 해시로 확인)
"""
import argparse, json, random, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_address_trap_eval as ev
import augment_address_v2 as av

POS_T = [
    "새 주소 알려 드려요. {d}", "청첩장은 {d}로 보내 줘.", "경품 받을 주소: {d}", "{d}로 이사 간다고 했잖아.",
    "제 자취방이 {d}예요.", "우편물 수령지 {d}", "{d}에서 언니랑 같이 살아요.", "등본상 주소는 {d}입니다.",
    "{d}로 반찬 좀 보내 주세요.", "선물 보낼 곳은 {d}야.",
]
NEG_ROAD_T = ["{d}에 새로 생긴 국밥집 가 봤어?", "{d} 은행나무길이 예쁘더라.", "{d} 공영주차장은 유료예요."]
NEG_APT_T = ["{d} 분양 소식 들었어요?", "{d} 놀이터 리모델링한대요.", "{d} 시세가 많이 올랐더라."]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=31)
    a = ap.parse_args()
    rng = random.Random(a.seed)

    used = set(ev.POS + ev.NEG_PLACE + ev.NEG_LIVE + ev.NEG_ROAD + ev.NEG_BUILD + ev.BORDER_ROAD_T + ev.BORDER_ADMIN_T
               + av.POS_T + av.NEG_ROAD_T)
    for t in POS_T + NEG_ROAD_T + NEG_APT_T:
        assert t not in used, f"다른 세트와 같은 문장 틀: {t}"

    names = json.loads((ROOT / "data" / "juso" / "names.json").read_text(encoding="utf-8"))
    base = lambda r: re.sub(r"\d.*$", "", r)
    train_road_base = {base(r) for r in names["roads"]["train"]}
    roads = [r for r in names["roads"]["holdout"] if base(r) not in train_road_base]
    base_roads = [r for r in roads if not re.search(r"\d", r)]
    apts = names["apts"]["holdout"]
    dongs = names["dongs"]["holdout"]
    regions = names["regions"]["train"] + names["regions"]["holdout"]   # 지역명은 정답 밖이라 구분하지 않음
    print(f"사용할 holdout 이름: 도로명 {len(roads)} (숫자 없는 것 {len(base_roads)}), 아파트 {len(apts)}, 동 {len(dongs)}")

    def region(prob):
        return av.short_region(rng, *rng.choice(regions)) + " " if rng.random() < prob else ""

    def lot():
        return f"{rng.choice(dongs)} {rng.randint(1, 900)}" + (f"-{rng.randint(1, 40)}" if rng.random() < 0.6 else "")

    plan = [
        ("pos_road", 25, lambda: (region(0.3), [av.road_seg(rng, roads)]), POS_T, True),
        ("pos_lot", 15, lambda: (region(0.3), [lot()]), POS_T, True),
        ("pos_apt", 30, lambda: (region(0.2), [av.apt_seg(rng, apts)]), POS_T, True),
        ("pos_full", 15, lambda: (region(0.5), [av.road_seg(rng, roads), av.apt_seg(rng, apts)]), POS_T, True),
        ("pos_floor", 15, lambda: (region(0.5), [av.road_seg(rng, roads), av.floor_seg(rng)]), POS_T, True),
        ("neg_road", 15, lambda: (region(0.6), [rng.choice(base_roads)]), NEG_ROAD_T, False),
        ("neg_apt", 15, lambda: ("", [rng.choice(apts)]), NEG_APT_T, False),
    ]

    out = ROOT / "data" / "out"
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "aug_address.jsonl",
                 "date_trap_eval.jsonl", "address_trap_eval.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    rows = []
    for kind, n, make, temps, positive in plan:
        got, tries = 0, 0
        while got < n and tries < n * 50:
            tries += 1
            pre, segs = make()
            r = av.build(rng.choice(temps), pre, segs, positive)
            if r["text"] in seen:
                continue
            seen.add(r["text"]); r["kind"] = kind; rows.append(r); got += 1
    rng.shuffle(rows)

    path = out / "address_real_eval.jsonl"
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
