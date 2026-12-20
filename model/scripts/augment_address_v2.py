"""주소 증강 데이터 생성 (v2).

팀원의 augment_address.py를 바탕으로, 팀 결정(docs/model-plan.md 6절 상세 주소 기준)과
주소 평가 결과(docs/training-04-address-aug.md 3절)에 맞게 다시 작성했다. 원본은 그대로 둔다.

원본과 달라진 점
  - 정답 표시를 KDPII 방식으로 맞춤
      * 시·구 같은 지역명은 정답 구간에서 뺀다 (문장에는 있어도 됨)
      * "도로명+번호"와 "건물이름+동호수"(또는 "N층 M호")는 별개 구간
      * 건물이름+동호수는 이름까지 한 구간
  - 평가에서 약했던 것만 넣는다: "N층 M호", 다양한 건물 이름 + 동호수, 지역명 없는 도로명+번호
  - 뺀 것: 장소명·건물명·숫자 행정동 반례 (이미 헛경고 0 이거나 질문 2 결정과 반대),
           도로명 단독 양성 (질문 3: 경고 안 함)
  - 양: 양성 약 600 (질문 5), 반례는 "숫자 없는 도로명" 소량만
  - 이름은 도로명주소 DB에서 뽑은 목록(names.json의 train)을 쓴다. 번호·동호수는 무작위.
    (실제 도로명 + 실제 건물번호를 묶으면 실제 주소가 되므로 번호는 DB에서 가져오지 않는다)
  - 조사는 받침에 맞춘다 (평가 세트 스크립트의 fix_josa 사용)
  - 결과를 바로 학습 형식(jsonl)으로 저장한다 (aug_birth.jsonl과 같은 형식)

평가 세트와 겹치지 않게
  - 이름: names.json 단계에서 평가 세트 이름을 이미 뺐다
  - 문장 틀: 평가 세트와 같은 틀은 쓰지 않는다 (실행 때 검사)
  - 문장: train/valid/다른 증강/평가 세트와 같은 문장은 버린다

입력: model/data/juso/names.json (extract_juso_names.py로 만듦)
출력: model/data/out/aug_address.jsonl
실행: python model/scripts/augment_address_v2.py [--seed 7]
"""
import argparse, json, random, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_address_trap_eval as ev  # 평가 세트 문장 틀, 조사 맞추기

# 양성 문장 틀: 팀원 스크립트의 틀 + 추가. 평가 세트와 같은 틀은 실행 때 걸러진다.
POS_T = [
    "제 주소는 {d}입니다.", "저는 {d}에 살아요.", "배송지는 {d}로 해주세요.", "{d}로 보내주시면 됩니다.",
    "이사 갈 곳은 {d}입니다.", "수거 주소는 {d}예요.", "{d}인데 확인 부탁드립니다.", "주소: {d}", "{d}",
    "울 엄마 집은 {d}야.", "친구가 {d}에 살고 있어.", "저번에 {d}로 이사했어.", "택배는 {d}로 부탁드려요.",
    "현재 거주지는 {d}입니다.", "{d} 맞으시죠?", "나 지금 {d}에서 자취해.", "받으실 주소는 {d}입니다.",
    "{d}임", "{d}로 보내줘.", "저 {d} 사는데요.", "주소 입력할게요. {d}", "거주지 변경했습니다. {d}",
    # 추가 (대화·메신저·양식 말투)
    "배송 주소 {d} 맞나요?", "{d}로 퀵 보내 주세요.", "고지서는 {d}로 와요.", "할머니 댁 주소 {d}",
    "{d}로 전입신고 했어요.", "기사님 {d}까지 가 주세요.", "도착지: {d}", "{d}에서 3년째 살고 있어요.",
]
# 반례: 숫자 없는 도로명 (질문 3: 경고 안 함). 평가 세트의 border_road 틀과 다르게 만든다.
NEG_ROAD_T = [
    "{d} 쪽에 새 빵집이 생겼어.", "{d} 따라 산책하기 좋아요.", "{d} 근처에서 내려 주세요.",
    "{d}에 벚꽃이 피었대요.", "{d} 방향 버스 타면 돼.", "{d} 지나서 우회전하세요.",
]


def short_region(rng, sido, sigungu):
    """앞에 붙일 지역명. 정답 구간에는 들어가지 않는다."""
    s = re.sub(r"(특별자치시|특별자치도|통합특별시|특별시|광역시)$", "", sido)
    if not sigungu:
        return rng.choice([sido, s + "시"])
    return rng.choice([f"{sido} {sigungu}", f"{s} {sigungu}", sigungu])


def road_seg(rng, roads):
    road = rng.choice(roads)
    k = rng.random()
    if k < 0.65:
        return f"{road} {rng.randint(1, 400)}"
    return f"{road} {rng.randint(1, 400)}-{rng.randint(1, 30)}"


def apt_seg(rng, apts):
    a = rng.choice(apts)
    k = rng.random()
    ho = f"{rng.randint(1, 25) * 100 + rng.randint(1, 8)}호"
    if k < 0.55:
        return f"{a} {rng.randint(101, 135)}동 {ho}"
    if k < 0.75:
        return f"{a} {ho}"
    if k < 0.9:
        return f"{a} {rng.choice('ABCD')}동 {rng.randint(1, 5) * 100 + rng.randint(1, 6)}호"
    return f"{a} {rng.choice(['가', '나', '다'])}동 {rng.randint(1, 5) * 100 + rng.randint(1, 6)}호"


def floor_seg(rng):
    f = rng.randint(1, 20)
    return f"{f}층 {f * 100 + rng.randint(1, 12)}호" if rng.random() < 0.8 else f"{f}층"


def build(template, prefix, segments, positive):
    start = template.index("{d}")
    value = " ".join(segments)
    rest = ev.fix_josa(value, template[start + 3:])
    text = template[:start] + prefix + value + rest
    spans, pos = [], start + len(prefix)
    for seg in segments:
        if positive:
            assert text[pos:pos + len(seg)] == seg
            spans.append({"start": pos, "end": pos + len(seg), "type": "ADDRESS"})
        pos += len(seg) + 1
    return {"text": text, "spans": spans}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--road", type=int, default=120, help="도로명+번호 (지역명 없는 꼴 위주)")
    ap.add_argument("--lot", type=int, default=40, help="지번")
    ap.add_argument("--apt", type=int, default=200, help="건물이름+동호수")
    ap.add_argument("--full", type=int, default=80, help="도로명+번호, 건물이름+동호수 (두 구간)")
    ap.add_argument("--floor", type=int, default=150, help="도로명+번호, N층 M호 (두 구간)")
    ap.add_argument("--neg-road", type=int, default=40, help="반례: 숫자 없는 도로명")
    a = ap.parse_args()
    rng = random.Random(a.seed)

    names = json.loads((ROOT / "data" / "juso" / "names.json").read_text(encoding="utf-8"))
    regions = names["regions"]["train"]
    roads = names["roads"]["train"]
    base_roads = [r for r in roads if not re.search(r"\d", r)]   # 반례용: 번길·숫자 없는 도로명
    dongs = names["dongs"]["train"]
    apts = names["apts"]["train"]
    # 평가 세트 이름으로 시작하거나 그 이름을 품은 이름도 뺀다 (예: "가람로12번길")
    roads = [r for r in roads if not any(r.startswith(e) for e in ev.ROADS)]
    base_roads = [r for r in base_roads if not any(r.startswith(e) for e in ev.ROADS)]
    apts = [x for x in apts if not any(e in x for e in ev.APTS)]
    dongs = [x for x in dongs if x not in ev.DONGS]

    # 평가 세트와 같은 문장 틀은 쓰지 않는다
    eval_t = set(ev.POS + ev.NEG_PLACE + ev.NEG_LIVE + ev.NEG_ROAD + ev.NEG_BUILD + ev.BORDER_ROAD_T + ev.BORDER_ADMIN_T)
    pos_t = [t for t in POS_T if t not in eval_t]
    neg_t = [t for t in NEG_ROAD_T if t not in eval_t]
    if len(pos_t) < len(POS_T):
        print("평가 세트와 같아서 뺀 틀:", [t for t in POS_T if t in eval_t])

    out_dir = ROOT / "data" / "out"
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "test.jsonl", "aug_birth.jsonl", "date_trap_eval.jsonl", "address_trap_eval.jsonl"):
        p = out_dir / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}

    def region(prob):
        if rng.random() < prob:
            return short_region(rng, *rng.choice(regions)) + " "
        return ""

    makers = {
        "road": (a.road, lambda: (region(0.3), [road_seg(rng, roads)]), pos_t, True),
        "lot": (a.lot, lambda: (region(0.3), [f"{rng.choice(dongs)} {rng.randint(1, 900)}" + (f"-{rng.randint(1, 40)}" if rng.random() < 0.6 else "")]), pos_t, True),
        "apt": (a.apt, lambda: (region(0.2), [apt_seg(rng, apts)]), pos_t, True),
        "full": (a.full, lambda: (region(0.5), [road_seg(rng, roads), apt_seg(rng, apts)]), pos_t, True),
        "floor": (a.floor, lambda: (region(0.5), [road_seg(rng, roads), floor_seg(rng)]), pos_t, True),
        "neg_road": (a.neg_road, lambda: (region(0.7), [rng.choice(base_roads)]), neg_t, False),
    }
    rows, stat = [], {}
    for kind, (n, make, temps, positive) in makers.items():
        got, tries = 0, 0
        while got < n and tries < n * 50:
            tries += 1
            pre, segs = make()
            row = build(rng.choice(temps), pre, segs, positive)
            if row["text"] in seen:
                continue
            seen.add(row["text"]); rows.append(row); got += 1
        stat[kind] = got
    rng.shuffle(rows)

    path = out_dir / "aug_address.jsonl"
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
