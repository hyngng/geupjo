"""날짜 함정 평가 세트 생성 (평가 전용, 학습에 쓰지 않음).

목적: 생년월일 증강(augment_birth.py)이 정말 도움이 되는지 확인한다.
KDPII valid에는 "생일이 아닌 날짜"가 적어서 증강 효과가 점수에 거의 나타나지 않는다.

augment_birth.py와의 차이
  - 문장 틀을 전부 새로 썼다 (학습에 쓴 틀을 외워서 맞히는 것을 막기 위해). 겹치는 문장은 버린다.
  - 다른 seed(777)를 쓴다.
  - 채팅·게시글 같은 말투 문장을 섞었다.

만드는 것
  - 정답 있음(양성): 생년월일이 들어간 문장 (6·8자리, 점·하이픈·슬래시, "98년생", 생일 단서가 있는 월일)
  - 정답 없음(음성): 생일이 아닌 날짜, 단서 없는 월일, 날짜가 아닌 숫자

날짜·숫자는 모두 무작위로 만든 가짜다.
출력: model/data/out/date_trap_eval.jsonl  (정답 구간은 날짜 표현만, 조사 제외)
      각 줄에 "kind" 필드가 있다: pos / neg_date / neg_md / neg_num
실행: python model/scripts/make_date_trap_eval.py [--n-pos 60 --n-neg 100 --seed 777]
"""
import argparse, calendar, json, random
from pathlib import Path


def rand_date(rng, y0, y1):
    y = rng.randint(y0, y1); m = rng.randint(1, 12)
    return y, m, rng.randint(1, calendar.monthrange(y, m)[1])


FORMATS = [
    lambda y, m, d: f"{y}년 {m}월 {d}일",
    lambda y, m, d: f"{y % 100:02d}년 {m}월 {d}일",
    lambda y, m, d: f"{y}.{m:02d}.{d:02d}",
    lambda y, m, d: f"{y}-{m:02d}-{d:02d}",
    lambda y, m, d: f"{y}/{m}/{d}",
    lambda y, m, d: f"{y % 100:02d}{m:02d}{d:02d}",
    lambda y, m, d: f"{y}{m:02d}{d:02d}",
    lambda y, m, d: f"{y}년 {m:02d}월 {d:02d}일",
]

POS = [
    "가입 폼에 생년월일 {d}라고 썼는데 틀렸나요?", "{d}생입니다. 앞으로 잘 부탁드립니다.",
    "저희 딸은 {d}에 태어났고 몸무게는 3킬로였어요.", "신청자 생년월일: {d}", "태어난 날이 {d}라서 사주를 보고 싶어요.",
    "아버지 생신이 {d}셔서 가족 모임을 잡았어요.", "본인은 {d}에 출생하였습니다.", "혹시 생년월일 {d} 맞으세요?",
    "제 생일 {d} 잊지 말고 챙겨 주세요.", "사용자 정보 확인: 이름 홍길동, 생일 {d}", "{d}에 태어난 사람은 어떤 성격일까요?",
    "신분증에 적힌 생년월일이 {d}인데 맞습니다.",
]
POS_YEAR = ["{d}인데 같은 나이 친구 있나요?", "나는 {d}이라서 그 노래 기억해.", "{d} 모임 후기입니다.", "제 와이프는 {d}이에요."]
POS_MD = ["내 생일 {d}인 거 알지?", "생일이 {d}이라 그날은 약속 못 잡아요.", "오빠 생일 {d}이야, 선물 뭐가 좋을까?",
          "생일은 {d}입니다, 별자리가 궁금해요."]

NEG = [
    "문서 작성일: {d}", "택배는 {d}에 보냈습니다.", "환불은 {d}까지 신청 가능해요.", "{d} 기준으로 집계했습니다.",
    "공고일은 {d}이고 접수는 다음 주부터예요.", "이번 세미나는 {d}에 열립니다.", "제출 기한이 {d}라 서둘러야 해요.",
    "영수증 날짜가 {d}로 찍혀 있어요.", "수리는 {d}에 끝날 예정이에요.", "{d}에 서버 점검이 진행되오니 양해 바랍니다.",
    "면접은 {d}에 보기로 했어요.", "개강일이 {d}라서 교재를 사야 해요.", "수료증 발급일: {d}", "최종 수정일은 {d}입니다.",
    "{d}에 비행기를 예약해 뒀어요.", "납입일은 {d}이니 확인해 주세요.",
]
NEG_MD = ["{d}에 병원 예약이 있어요.", "{d}까지 답장 주세요.", "{d}에 모이기로 했죠?", "{d}부터 세일입니다.", "{d}은 공휴일이라 쉬어요."]
NEG_NUM = [
    ("운송장 번호 {n} 조회해 주세요.", 10), ("전화 대신 {n}로 문의 주세요.", 4), ("{n}번 게이트로 오세요.", 2),
    ("재고가 {n}개 남았어요.", 3), ("방 번호는 {n}호입니다.", 3), ("{n}원에 구매했어요.", 6),
    ("문서 번호 {n}를 참고하세요.", 8), ("코드 {n}를 입력하면 할인돼요.", 6), ("{n}명이 참석했습니다.", 3),
]


def make_pos(rng):
    r = rng.random()
    if r < 0.12:
        y = rng.randint(1950, 2012)
        return rng.choice(POS_YEAR), (f"{y % 100:02d}년생" if rng.random() < 0.6 else f"{y}년생"), "pos"
    if r < 0.24:
        return rng.choice(POS_MD), f"{rng.randint(1, 12)}월 {rng.randint(1, 28)}일", "pos"
    y, m, d = rand_date(rng, 1950, 2012)
    return rng.choice(POS), rng.choice(FORMATS)(y, m, d), "pos"


def make_neg(rng):
    r = rng.random()
    if r < 0.2:
        return rng.choice(NEG_MD), f"{rng.randint(1, 12)}월 {rng.randint(1, 28)}일", "neg_md"
    if r < 0.4:
        t, n = rng.choice(NEG_NUM)
        return t, "".join(str(rng.randint(0, 9)) for _ in range(n)), "neg_num"
    y, m, d = rand_date(rng, 2018, 2027)
    return rng.choice(NEG), rng.choice(FORMATS)(y, m, d), "neg_date"


def build(template, value, kind):
    key = "{d}" if "{d}" in template else "{n}"
    start = template.index(key)
    text = template.replace(key, value)
    spans = [{"start": start, "end": start + len(value), "type": "BIRTH"}] if kind == "pos" else []
    return {"text": text, "spans": spans, "kind": kind}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n-pos", type=int, default=60)
    ap.add_argument("--n-neg", type=int, default=100)
    ap.add_argument("--seed", type=int, default=777)
    a = ap.parse_args()
    out = Path(__file__).resolve().parents[1] / "data" / "out"; out.mkdir(parents=True, exist_ok=True)
    seen = set()
    for name in ("aug_birth.jsonl", "train.jsonl", "valid.jsonl"):   # 학습·검증에 쓴 문장과 겹치면 안 됨
        p = out / name
        if p.exists():
            seen |= {json.loads(l)["text"] for l in open(p, encoding="utf-8")}
    rng = random.Random(a.seed)
    rows = []
    for n, fn in ((a.n_pos, make_pos), (a.n_neg, make_neg)):
        got = tries = 0
        while got < n and tries < n * 50:
            tries += 1
            row = build(*fn(rng))
            if row["text"] in seen:
                continue
            seen.add(row["text"]); rows.append(row); got += 1
    rng.shuffle(rows)
    path = out / "date_trap_eval.jsonl"
    with open(path, "w", encoding="utf-8") as f:
        for r in rows:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    cnt = {}
    for r in rows:
        cnt[r["kind"]] = cnt.get(r["kind"], 0) + 1
    print(f"저장: {path}  전체 {len(rows)}문장 {cnt}")
    for r in rows[:10]:
        print(" ", r["kind"], r["text"], [r["text"][s["start"]:s["end"]] for s in r["spans"]])


if __name__ == "__main__":
    main()
