"""주소 함정 평가 세트 생성 (평가 전용, 학습에 쓰지 않음).

목적: 모델이 주소를 어디까지 잘 찾고, 주소가 아닌 것을 얼마나 잘 거르는지 확인한다.
KDPII valid에는 상세 주소 정답이 21개뿐이라 점수가 크게 흔들려서 따로 만든다.

기준: docs/address-scope-discussion.md 질문 1의 (가) -- 숫자가 있으면 상세 주소, 없으면 아님.
  - 팀원 증강 스크립트(augment_address.py)와 다른 지역·도로명·건물명·문장 틀을 쓴다.
    (학습에 쓴 틀을 외워서 맞히는 것을 막기 위해)
  - 기존 train/valid/증강 문장과 같은 문장은 버린다.

kind 종류
  pos_road        도로명 주소 ("가람로 45", "솔대로12번길 7")
  pos_lot         지번 주소 ("은행동 123-4")
  pos_apt         아파트·빌라 동호수 ("한결빌라 B동 201호")
  pos_full        도로명+번호 뒤에 아파트 동호수가 이어지는 복합 주소 (정답 구간 2개: 도로명+번호 / 건물이름+동호수)
  neg_place       숫자 없는 지명이 나오는 일반 문장 ("인천에 다녀왔어요")
  neg_place_live  숫자 없는 지명 + 거주 맥락 ("저는 대전에 살아요") -- 제안: 경고 안 함(L3에서 다룸)
  neg_road        일반 도로명 이야기 ("가람로에 교통 체증이 심해요")
  neg_building    일반 건물명 이야기 ("한결빌라 앞 편의점")
  neg_num         주소가 아닌 숫자 ("3번 출구", "502번 버스")
  neg_exc         숫자가 있지만 주소가 아닌 분명한 예외 ("2층 카페", "42번 국도", "4번 사물함") -- (가) 기준의 예외 유형.
                  neg_num과 달리 생년월일 증강(augment_birth.py)에 쓴 문장 틀과 겹치지 않게 만들었다.
  border_room     기관 안의 호실 ("305호 강의실", "병실", "회의실", "3호관") -- 특정인과 붙을 때만 문제라 경계 사례. 따로 본다.
  border_floor    도로명+번호 뒤에 "13층 1203호"가 이어지는 주소 -- KDPII에는 이런 표시가 없어 기준이 불확실. 따로 본다.
  border_admin    숫자 행정동 ("면목 4동") -- 질문 2의 경계 사례. 점수에 넣지 않고 따로 본다.
  border_road     도로명만 있는 주소 ("서울시 강남구 가람로") -- 질문 3의 경계 사례. 따로 본다.

지역·번호는 모두 가짜이며 실제 개인정보가 아니다.
출력: model/data/out/address_trap_eval.jsonl
  정답 구간은 숫자가 들어 있는 핵심 주소만이다. (조사 제외, 앞쪽 시·구 이름 제외 -- KDPII 표시 방식과 같음)
실행: python model/scripts/make_address_trap_eval.py [--seed 2024]

고정 (2026-12-09): seed 2024, 240문장, md5 cd60b846888e21e6d40978353f5f6999.
  모델 비교는 이 파일로만 한다. 결과를 본 뒤 문장이나 정답을 바꾸지 않는다.
  (부득이하게 바꾸면 새 해시를 남기고, 이전 결과와는 비교하지 않는다.)
"""
import argparse, json, random
from pathlib import Path

REGIONS = [
    "인천시 연수구", "대전시 유성구", "광주시 광산구", "전주시 완산구", "창원시 성산구",
    "청주시 흥덕구", "울산시 남구", "고양시 일산동구", "용인시 수지구", "천안시 서북구",
    "서귀포시", "춘천시", "세종시", "포항시 북구", "김해시",
]
ROADS = ["가람로", "솔대로", "한빛로", "푸른길", "새말로", "도담로", "누리로", "은행로", "청운로", "해맞이로", "다온대로", "별빛로"]
DONGS = ["은행동", "도담동", "가람동", "새말동", "청운동", "누리동", "솔밭동", "한결동", "다온동", "별빛동"]
APTS = ["초록마을아파트", "누리마루아파트", "아침햇살빌라", "물빛타운", "은하수아파트", "소담빌리지", "다온힐스", "세모래아파트", "한결빌라", "가온파크"]
ADMIN = ["면목 4동", "상계 6동", "신정 3동", "목 5동", "화곡 1동", "역삼 2동", "방배 3동", "서초 1동", "논현 2동", "대치 1동", "잠실 6동", "성수 1가 2동"]
PLACES = ["인천", "대전", "광주", "전주", "창원", "청주", "울산", "고양시", "용인시", "천안", "제주도", "춘천", "세종", "포항", "김해",
          "연수구", "유성구", "광산구", "수지구", "은행동", "도담동"]


def num(rng, a, b): return rng.randint(a, b)


# 주소 생성 함수는 ("앞쪽 지역명 + 공백" 또는 "", [정답 구간 문자열, ...]) 을 돌려준다.
# KDPII 표시 방식 (train의 숫자 포함 주소 195개 기준)
#   - 시·구 같은 지역명은 따로 표시한다 (94개가 앞에 지역명이 따로 있고, 지역명을 구간 안에 넣은 것은 0개).
#   - "도로명+번호"와 "건물이름+동호수"는 별개 구간이다 (바로 이어진 숫자 구간 24쌍. 둘을 한 구간으로 한 것은 0개).
#   - 건물이름+동호수는 이름까지 한 구간이다 (60개). "동호수만" 있는 구간은 0개.
# 그래서 정답은 이 방식을 따르고, 지역명은 문장에 있어도 정답에서 뺀다.
def road_addr(rng):
    r, road = rng.choice(REGIONS), rng.choice(ROADS)
    k = rng.random()
    if k < 0.3: return "", [f"{road} {num(rng, 1, 300)}"]
    if k < 0.5: return f"{r} ", [f"{road} {num(rng, 1, 300)}-{num(rng, 1, 20)}"]
    if k < 0.7: return "", [f"{road}{num(rng, 1, 90)}번길 {num(rng, 1, 60)}"]
    return f"{r} ", [f"{road} {num(rng, 1, 300)}"]


def lot_addr(rng):
    d = rng.choice(DONGS)
    k = rng.random()
    if k < 0.4: return "", [f"{d} {num(rng, 1, 800)}"]
    if k < 0.8: return "", [f"{d} {num(rng, 1, 800)}-{num(rng, 1, 40)}"]
    return f"{rng.choice(REGIONS)} ", [f"{d} {num(rng, 1, 800)}번지"]


def apt_addr(rng):
    a = rng.choice(APTS)
    k = rng.random()
    if k < 0.55: return "", [f"{a} {num(rng, 101, 130)}동 {num(rng, 1, 24) * 100 + num(rng, 1, 6)}호"]
    if k < 0.75: return "", [f"{a} {num(rng, 1, 24) * 100 + num(rng, 1, 6)}호"]   # "동" 없이 호수만: KDPII에는 이런 꼴이 없음
    if k < 0.9: return "", [f"{a} {rng.choice('ABCD')}동 {num(rng, 1, 15) * 100 + num(rng, 1, 5)}호"]
    return "", [f"{a} {num(rng, 101, 130)}동"]


def full_addr(rng):
    """도로명+번호, 그 뒤에 건물이름+동호수. 정답은 두 구간."""
    pre, base = f"{rng.choice(REGIONS)} ", f"{rng.choice(ROADS)} {num(rng, 1, 300)}"
    return pre, [base, f"{rng.choice(APTS)} {num(rng, 101, 130)}동 {num(rng, 1, 24) * 100 + num(rng, 1, 6)}호"]


def floor_addr(rng):
    """도로명+번호, 그 뒤에 층·호수. KDPII에 같은 꼴이 없어 경계 사례로 둔다."""
    pre, base = f"{rng.choice(REGIONS)} ", f"{rng.choice(ROADS)} {num(rng, 1, 300)}"
    return pre, [base, f"{num(rng, 1, 15)}층 {num(rng, 1, 15) * 100 + num(rng, 1, 9)}호"]


POS = [
    "집 주소 알려줄게, {d}", "{d}로 등기 보내주세요.", "나 요새 {d}에서 지내.", "배달은 {d}로 와 주세요.",
    "이사하고 주소가 {d}로 바뀌었어요.", "수령 장소: {d}", "부모님 댁이 {d}예요.", "회원정보에 {d}라고 적었어요.",
    "{d} 쪽으로 보내 주시겠어요?", "현 주소지는 {d}입니다.", "반품 수거지는 {d}입니다.", "우리 집은 {d}인데 놀러 와.",
    "택배 받을 곳 {d}", "{d}에 새로 이사 왔거든요.", "친구 집 주소가 {d}래.", "정확한 위치는 {d}예요.",
]
NEG_PLACE = [
    "{d}에 다녀왔어요.", "{d} 날씨 어때요?", "내일 {d}로 출장 가요.", "{d}에서 열리는 박람회 가보셨어요?",
    "{d} 근처 숙소 추천해 주세요.", "{d}는 물가가 비싸다던데.", "{d} 지하철 노선이 궁금해요.", "이번 주말에 {d} 갈까?",
    "{d}에 새로 생긴 카페 알아?", "{d} 맛집 좀 알려줘.",
]
NEG_LIVE = ["저는 {d}에 살아요.", "나 {d} 사는데 같이 보자.", "친구가 {d}에서 자취해.", "우리 가족은 {d}로 이사했어."]
NEG_ROAD = [
    "{d}에 교통 체증이 심해요.", "{d} 공사 때문에 우회해야 해요.", "{d}에서 마라톤 대회가 열려요.", "{d} 주변에 카페가 많아요.",
    "{d} 일부 구간이 통제됩니다.", "{d}에서 접촉사고가 났대요.",
]
NEG_BUILD = [
    "{d} 앞에 편의점이 있어요.", "{d} 근처에서 만나요.", "{d} 외벽 보수 공사를 한대요.", "{d} 주변 상권이 좋아요.",
    "{d} 앞 버스정류장이 혼잡해요.", "{d}에 새 카페가 생겼대요.",
]
NEG_NUM = [
    ("{n}번 출구에서 만나요.", (1, 9)), ("{n}번 버스를 타면 돼요.", (100, 999)), ("{n}호선으로 환승해야 해요.", (1, 9)),
    ("회의실은 {n}층이에요.", (2, 20)), ("{n}번 게이트로 가세요.", (1, 60)), ("{n}번 창구에서 접수하세요.", (1, 12)),
    ("{n}평짜리 사무실을 알아보는 중이에요.", (10, 99)), ("{n}층 약국이 어디예요?", (2, 12)),
]
BORDER_ROOM = [   # 기관 안의 호실: 특정인과 붙을 때만 문제 -> 경계 사례로 따로 본다
    ("{n}호 강의실에서 수업해요.", (101, 599)), ("{n}호 병실로 옮기셨대요.", (201, 899)), ("{n}호 회의실 예약했어요.", (101, 499)),
    ("공대 {n}호관에서 시험 봐요.", (1, 9)),
]
NEG_EXC = [
    ("{n}번 국도가 막힌대요.", (1, 90)), ("{n}층 카페에서 기다릴게요.", (2, 12)),
    ("지하 {n}층 주차장에 세웠어요.", (1, 4)), ("{n}번 홈에서 열차가 출발해요.", (1, 12)), ("{n}번 사물함에 두고 갔어요.", (1, 200)),
    ("{n}번 라인에서 불량이 났어요.", (1, 9)), ("제{n}호 법정에서 재판이 열려요.", (1, 9)), ("{n}호기 점검이 끝났어요.", (1, 6)),
]
BORDER_ROAD_T = ["{d}에서 약속 잡았어.", "{d}로 가 주세요.", "우리 동네는 {d}야."]
BORDER_ADMIN_T = ["{d}에 살아요.", "{d} 주민센터에 다녀왔어요.", "{d}에 맛집이 많아요.", "{d}으로 이사했어."]


# 받침에 맞게 조사를 고른다. (받침 있을 때, 없을 때). "로"는 ㄹ 받침 뒤에도 "로".
JOSA = [("으로", "로"), ("이에요", "예요"), ("이라고", "라고"), ("이래", "래"), ("이야", "야"), ("은", "는")]
DIGIT = {"0": "영", "1": "일", "2": "이", "3": "삼", "4": "사", "5": "오", "6": "육", "7": "칠", "8": "팔", "9": "구"}


def last_syllable(value):
    """값을 읽을 때 마지막 글자. 숫자는 한자어로 읽는다 (30 -> 십, 100 -> 백, 1204 -> 사)."""
    m = len(value) - len(value.rstrip("0"))
    if m and value[:len(value) - m][-1:].isdigit():
        return "십백천만"[min(m, 4) - 1]
    c = value[-1]
    return DIGIT.get(c, c)


def jongseong(ch):
    o = ord(ch) - 0xAC00
    return o % 28 if 0 <= o < 11172 else 0   # 0: 받침 없음, 8: ㄹ


def fix_josa(value, rest):
    """rest는 템플릿에서 값 바로 뒤 부분. 받침에 맞게 앞쪽 조사를 바꾼다."""
    j = jongseong(last_syllable(value))
    for has, no in JOSA:
        for cur in (has, no):
            if rest.startswith(cur):
                if has == "으로":
                    new = no if j in (0, 8) else has
                else:
                    new = has if j else no
                return new + rest[len(cur):]
    return rest


def build(template, segments, kind, positive, prefix=""):
    """segments는 정답 구간 문자열 목록. 문장에는 공백으로 이어 붙인다."""
    key = "{d}" if "{d}" in template else "{n}"
    start = template.index(key)
    value = " ".join(segments)
    head, rest = template[:start], template[start + len(key):]
    if key == "{d}":
        rest = fix_josa(value, rest)
    text = head + prefix + value + rest
    spans, pos = [], start + len(prefix)
    for seg in segments:
        if positive:
            spans.append({"start": pos, "end": pos + len(seg), "type": "ADDRESS"})
        pos += len(seg) + 1
    return {"text": text, "spans": spans, "kind": kind}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=2024)
    a = ap.parse_args()
    out = Path(__file__).resolve().parents[1] / "data" / "out"; out.mkdir(parents=True, exist_ok=True)
    seen = set()
    for name in ("train.jsonl", "valid.jsonl", "aug_birth.jsonl", "date_trap_eval.jsonl"):
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}
    rng = random.Random(a.seed)

    def gen(kind, n, value_fn, templates, positive):
        rows, tries = [], 0
        while len(rows) < n and tries < n * 80:
            tries += 1
            t = rng.choice(templates)
            pre = ""
            if kind in ("neg_num", "neg_exc", "border_room"):
                t, (lo, hi) = t
                v = [str(rng.randint(lo, hi))]
            else:
                v = value_fn(rng)
                if isinstance(v, tuple):
                    pre, v = v
                elif isinstance(v, str):
                    v = [v]
            row = build(t, v, kind, positive, pre)
            if row["text"] in seen:
                continue
            seen.add(row["text"]); rows.append(row)
        return rows

    rows = []
    rows += gen("pos_road", 20, road_addr, POS, True)
    rows += gen("pos_lot", 15, lot_addr, POS, True)
    rows += gen("pos_apt", 20, apt_addr, POS, True)
    rows += gen("pos_full", 15, full_addr, POS, True)
    rows += gen("neg_place", 25, lambda r: r.choice(PLACES), NEG_PLACE, False)
    rows += gen("neg_place_live", 15, lambda r: r.choice(PLACES), NEG_LIVE, False)
    rows += gen("neg_road", 15, lambda r: r.choice(ROADS), NEG_ROAD, False)
    rows += gen("neg_building", 15, lambda r: r.choice(APTS), NEG_BUILD, False)
    rows += gen("neg_num", 20, None, NEG_NUM, False)
    rows += gen("border_floor", 10, floor_addr, POS, True)
    rows += gen("border_admin", 15, lambda r: r.choice(ADMIN), BORDER_ADMIN_T, True)       # (가) 기준: 숫자 있음 -> 주소
    rows += gen("border_road", 15, lambda r: f"{r.choice(REGIONS)} {r.choice(ROADS)}", BORDER_ROAD_T, False)  # (가) 기준: 숫자 없음 -> 주소 아님
    rows += gen("neg_exc", 24, None, NEG_EXC, False)
    rows += gen("border_room", 16, None, BORDER_ROOM, False)   # 점수에 넣지 않고 얼마나 잡는지만 본다
    rng.shuffle(rows)
    path = out / "address_trap_eval.jsonl"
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
        print(" ", r["kind"], r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
