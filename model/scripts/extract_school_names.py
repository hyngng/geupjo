"""학교 목록(공공데이터)에서 학교명 증강·평가에 쓸 이름을 뽑는다.

입력 (model/data/school/, 저장소에 올리지 않음)
  전국초중등학교위치표준데이터.csv      (한국교육시설안전원, 초·중·고 12,004곳)
  전국대학및전문대학정보표준데이터.csv  (한국대학교육협의회, 대학원 제외 418곳)
출력: model/data/school/school_names.json

뽑는 것
  k12_full   초·중·고 정식 이름 ("서경초등학교")
  k12_short  줄인 이름 ("서경초", "안산고", "전남여상", "대원외고")
  univ_full  대학 정식 이름 ("경희대학교", 캠퍼스 괄호는 뺌)
  univ_short 줄인 이름 ("경희대", "숙명여대", "공주교대")
  nick       흔히 쓰는 별칭 (목록에 없어서 직접 만든 것: "고대", "카이스트", "한예종")

KDPII train의 학교명 785개 중 절반 이상이 "OO대"(399), "OO고"(122) 같은 줄인 이름이라 줄인 이름을 꼭 넣는다.

나누기: 이름마다 해시로 train(90%) / holdout(10%). holdout은 "처음 보는 학교" 평가에만 쓴다.
  별칭은 수가 적어 직접 나눈다 (NICK_EVAL). valid에서 놓친 "고대", "연대", "홍대", "카이스트"는
  실제로 자주 쓰는 이름이라 학습에 넣는다. 그래서 valid의 이 이름들이 좋아지는 것은 일반화가 아니라
  학습한 결과이고, 일반화는 holdout 평가로 본다.

실행: python model/scripts/extract_school_names.py
"""
import csv, hashlib, json, re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "data" / "school"

# 목록에서 규칙으로 만들 수 없는 별칭. 다른 뜻이 흔한 것("성대", "중대", "한대", "동대", "공사", "해사", "전대", "경대")은 뺐다.
NICK = ["고대", "연대", "홍대", "이대", "건대", "외대", "한국외대", "한예종", "카이스트", "포스텍", "지스트", "유니스트",
        "디지스트", "숙대", "시립대", "과기대", "충대", "한체대", "교원대", "육사", "경찰대", "민사고", "이화여대",
        "성신여대", "덕성여대", "동덕여대", "서울여대", "서울과기대", "한예대", "국민대", "서울시립대"]
NICK_EVAL = {"숙대", "시립대", "교원대", "포스텍", "경찰대", "서울여대", "유니스트"}   # 처음 보는 별칭 평가용

# 고등학교 종류별 줄임 (긴 것부터 맞춘다)
HIGH_SHORT = [("여자상업고등학교", "여상"), ("상업고등학교", "상고"), ("공업고등학교", "공고"), ("외국어고등학교", "외고"),
              ("과학고등학교", "과고"), ("예술고등학교", "예고"), ("체육고등학교", "체고"), ("여자고등학교", "여고"),
              ("고등학교", "고")]
MID_SHORT = [("여자중학교", "여중"), ("중학교", "중")]


def read(fn):
    for enc in ("utf-8-sig", "cp949"):
        try:
            return list(csv.DictReader(open(DIR / fn, encoding=enc)))
        except UnicodeDecodeError:
            continue
    raise RuntimeError(fn)


def short_k12(name):
    if name.endswith("초등학교"):
        return name[:-4] + "초"
    for full, s in HIGH_SHORT + MID_SHORT:
        if name.endswith(full) and len(name) > len(full):
            return name[:-len(full)] + s
    return None


def short_univ(name):
    for full, s in [("여자대학교", "여대"), ("교육대학교", "교대"), ("대학교", "대")]:
        if name.endswith(full) and len(name) > len(full):
            return name[:-len(full)] + s
    return None


def split(name):
    return "holdout" if int(hashlib.md5(name.encode("utf-8")).hexdigest(), 16) % 10 == 0 else "train"


def main():
    k12 = read("전국초중등학교위치표준데이터.csv")
    univ = read("전국대학및전문대학정보표준데이터.csv")

    # 분교장처럼 긴 이름("가거도초등학교신안흑산중학교가거도분교장")은 실제 글에 거의 안 나와 뺀다
    k12_full = sorted({r["학교명"].strip() for r in k12
                       if re.fullmatch(r"[가-힣A-Za-z0-9]+", r["학교명"].strip()) and "분교" not in r["학교명"] and len(r["학교명"].strip()) <= 14})
    univ_full = sorted({re.sub(r"\(.*?\)", "", r["학교명"]).strip() for r in univ if r["대학구분명"] != "대학원"})
    univ_full = [u for u in univ_full if re.fullmatch(r"[가-힣A-Za-z0-9]+", u)]

    out = {"k12_full": {"train": [], "holdout": []}, "k12_short": {"train": [], "holdout": []},
           "univ_full": {"train": [], "holdout": []}, "univ_short": {"train": [], "holdout": []},
           "nick": {"train": [n for n in NICK if n not in NICK_EVAL], "holdout": [n for n in NICK if n in NICK_EVAL]}}
    nick_set = set(NICK)
    for full in k12_full:
        part = split(full)               # 정식 이름과 줄인 이름은 같은 쪽에 둔다
        out["k12_full"][part].append(full)
        s = short_k12(full)
        if s and len(s) >= 2:
            out["k12_short"][part].append(s)
    for full in univ_full:
        part = split(full)
        out["univ_full"][part].append(full)
        s = short_univ(full)
        if s and s not in nick_set:
            out["univ_short"][part].append(s)
    for k in out:
        for p in out[k]:
            out[k][p] = sorted(set(out[k][p]))
    # 줄인 이름이 겹치면(같은 이름의 학교가 여러 지역에) train/holdout 양쪽에 같은 이름이 생길 수 있어 holdout에서 뺀다
    for k in ("k12_short", "univ_short", "k12_full", "univ_full"):
        tr = set(out[k]["train"])
        out[k]["holdout"] = [x for x in out[k]["holdout"] if x not in tr]

    path = DIR / "school_names.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("저장:", path)
    for k, v in out.items():
        print(f"  {k}: train {len(v['train'])}, holdout {len(v['holdout'])}  예: {v['train'][:5]}")


if __name__ == "__main__":
    main()
