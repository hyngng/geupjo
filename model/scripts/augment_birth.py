"""생년월일 증강 데이터 생성 (train 전용).

만드는 것
  - 형식 보강: 6·8자리, 점·하이픈·슬래시, "98년생" 등 KDPII에 거의 없는 형식 (정답: BIRTH)
  - 날짜 반례: 발급일·회의·결제·마감 같은 생년월일이 아닌 날짜 (정답 없음)
  - 숫자 반례: 주문번호·인증번호·우편번호·부대 번호 등 날짜가 아닌 숫자 (정답 없음)
  - 연도 없는 날짜: "생일은 5월 12일"처럼 생일 단서가 있을 때만 BIRTH, 단서가 없으면 정답 없음

날짜는 모두 무작위로 만든 가짜이며 실제 개인정보가 아니다.
출력: model/data/out/aug_birth.jsonl  (convert_bio.py의 출력과 같은 형식)
실행: python model/scripts/augment_birth.py [--n-pos 500 --n-neg 500 --seed 42]
"""
import argparse, calendar, json, random
from pathlib import Path


def rand_date(rng, y0, y1):
    y = rng.randint(y0, y1); m = rng.randint(1, 12)
    d = rng.randint(1, calendar.monthrange(y, m)[1])
    return y, m, d


# 형식 이름 -> (함수, 가중치). 가중치는 KDPII가 이미 "N년 N월 N일"을 많이 가지고 있어 그 외를 늘림.
FORMATS = {
    "ymd_kr":   (lambda y, m, d: f"{y}년 {m}월 {d}일", 2),
    "ymd_kr2":  (lambda y, m, d: f"{y % 100:02d}년 {m}월 {d}일", 1),
    "ymd_kr3":  (lambda y, m, d: f"{y}년 {m:02d}월 {d:02d}일", 1),
    "dot":      (lambda y, m, d: f"{y}.{m}.{d}", 1),
    "dot2":     (lambda y, m, d: f"{y}.{m:02d}.{d:02d}", 1),
    "hyphen":   (lambda y, m, d: f"{y}-{m:02d}-{d:02d}", 1),
    "slash":    (lambda y, m, d: f"{y}/{m:02d}/{d:02d}", 1),
    "six":      (lambda y, m, d: f"{y % 100:02d}{m:02d}{d:02d}", 2),
    "eight":    (lambda y, m, d: f"{y}{m:02d}{d:02d}", 1),
}


def pick_format(rng):
    names = list(FORMATS); w = [FORMATS[n][1] for n in names]
    return FORMATS[rng.choices(names, w)[0]][0]


# {d}는 날짜 표현 하나. 정답 구간은 날짜 표현만이고 뒤의 조사·어미는 포함하지 않는다.
POS = [
    "생년월일은 {d}입니다.", "제 생일은 {d}이에요.", "저는 {d}에 태어났어요.", "{d}에 태어났습니다.",
    "생일이 {d}인데 축하해줘.", "우리 아들 생일이 {d}이라서 케이크 주문하려고요.",
    "본인 확인을 위해 생년월일 {d} 입력해 주세요.", "생년월일 {d} 맞으시죠?",
    "저 {d}생이에요.", "남편 생일은 {d}이야, 기억해 둬.", "아이 생일은 {d}이고 돌잔치는 따로 해요.",
    "고객님 생년월일이 {d} 맞나요?", "내 생일은 {d}이니까 선물 잊지 마.", "회원가입할 때 생일을 {d}로 적었어요.",
]
# 연도만 있는 표현: "98년생" 꼴
POS_YEAR = ["저는 {d}이에요.", "{d}이라 같은 학번이네요.", "제 동생은 {d}이에요.", "{d}인데 올해 서른이에요."]
# 연도 없는 날짜 + 생일 단서
POS_MD = ["생일은 {d}이에요.", "제 생일이 {d}이라서 그날 휴가를 썼어요.", "엄마 생일은 {d}이야.", "생일이 {d}인데 뭐 먹을까?"]

NEG = [
    "발급일은 {d}입니다.", "회의는 {d}에 합니다.", "유효기간은 {d}까지입니다.", "{d}에 결제됐어요.",
    "배송은 {d}에 도착 예정이에요.", "예약일은 {d}이에요.", "마감은 {d}까지예요.", "입사일은 {d}입니다.",
    "시험은 {d}에 있어요.", "계약 만료일이 {d}이라서 갱신해야 해요.", "행사는 {d}부터 시작합니다.",
    "출발일은 {d}이고 돌아오는 날은 다음 주예요.", "접수 기간은 {d}까지입니다.", "{d}자 공문을 확인해 주세요.",
    "수업은 {d}에 시작해요.", "점검은 {d}에 진행됩니다.", "주문하신 상품은 {d}에 출고되었습니다.",
]
NEG_MD = ["{d}에 회의가 있어요.", "{d}까지 제출해 주세요.", "{d}에 예약했어요.", "{d}부터 휴가예요.", "{d}에 점검이 있습니다."]
NEG_NUM = [
    ("주문번호는 {n}입니다.", 6), ("인증번호 {n}를 입력해 주세요.", 6), ("우편번호는 {n}예요.", 5),
    ("{n}포병대대에서 근무했어요.", 3), ("{n}번 버스를 타면 돼요.", 3), ("접수번호는 {n}이고 처리 중이에요.", 6),
    ("승인번호 {n} 확인 부탁드립니다.", 6), ("강의실은 {n}호예요.", 3), ("회원번호가 {n}으로 되어 있네요.", 8),
]


def make_pos(rng):
    r = rng.random()
    if r < 0.12:
        y = rng.randint(1950, 2012)
        d = f"{y % 100:02d}년생" if rng.random() < 0.6 else f"{y}년생"
        return rng.choice(POS_YEAR), d
    if r < 0.22:
        d = f"{rng.randint(1, 12)}월 {rng.randint(1, 28)}일"
        return rng.choice(POS_MD), d
    y, m, dd = rand_date(rng, 1950, 2012)
    return rng.choice(POS), pick_format(rng)(y, m, dd)


def make_neg(rng):
    r = rng.random()
    if r < 0.15:
        d = f"{rng.randint(1, 12)}월 {rng.randint(1, 28)}일"
        return rng.choice(NEG_MD), d
    if r < 0.35:
        t, n = rng.choice(NEG_NUM)
        return t, "".join(str(rng.randint(0, 9)) for _ in range(n))
    y, m, dd = rand_date(rng, 2018, 2027)
    return rng.choice(NEG), pick_format(rng)(y, m, dd)


def build(template, value, positive):
    key = "{d}" if "{d}" in template else "{n}"
    start = template.index(key)
    text = template.replace(key, value)
    spans = [{"start": start, "end": start + len(value), "type": "BIRTH"}] if positive else []
    if positive:
        assert text[start:start + len(value)] == value
    return {"text": text, "spans": spans}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n-pos", type=int, default=500)
    ap.add_argument("--n-neg", type=int, default=500)
    ap.add_argument("--seed", type=int, default=42)
    a = ap.parse_args()
    rng = random.Random(a.seed)
    seen, rows = set(), []
    for n, fn, pos in ((a.n_pos, make_pos, True), (a.n_neg, make_neg, False)):
        got = tries = 0
        while got < n and tries < n * 50:
            tries += 1
            row = build(*fn(rng), pos)
            if row["text"] in seen:
                continue
            seen.add(row["text"]); rows.append(row); got += 1
    rng.shuffle(rows)
    out = Path(__file__).resolve().parents[1] / "data" / "out"; out.mkdir(parents=True, exist_ok=True)
    with open(out / "aug_birth.jsonl", "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    pos = sum(1 for r in rows if r["spans"])
    print(f"저장: {out / 'aug_birth.jsonl'}  전체 {len(rows)}문장 (정답 있음 {pos}, 반례 {len(rows) - pos})")
    for r in rows[:12]:
        print(" ", r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
