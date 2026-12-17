"""공통 채점: 정답 jsonl + 모델별 예측 jsonl -> 같은 기준의 점수표.

실행: python model/scripts/score_spans.py <정답 jsonl> <예측1 jsonl> [<예측2 jsonl> ...] [--names 우리,newmean] [--errors] [--json out.json]
  예) python model/scripts/score_spans.py model/eval/web_test/web_test_v1.jsonl pred_ours.jsonl pred_newmean.jsonl --names 우리,newmean

기준 (docs/web-testset-guide.md 8절)
  - 대상: NAME, ADDRESS, SCHOOL, BIRTH. 그 밖의 예측 종류(COMPANY 포함)는 무시한다.
  - 직장명(COMPANY) 정답과 겹치는 예측은 맞음·틀림 어디에도 세지 않는다.
  - 느슨: 정답 글자(공백 제외)가 같은 종류 예측으로 전부 덮이면 찾음 / 예측이 같은 종류 정답과 겹치면 맞는 경고
  - 엄격: 종류·시작·끝(앞뒤 공백 제외)이 정답과 같아야 맞음
  - 문장 헛경고율: 4개 항목 정답이 없는 문장 중 경고가 하나라도 있는 비율
  - id로 정답과 예측을 맞춘다. 정답에 id가 없으면 줄 번호(0부터)를 쓴다.
"""
import argparse, json
from collections import defaultdict
from pathlib import Path

TYPES = ["NAME", "ADDRESS", "SCHOOL", "BIRTH"]
KO = {"NAME": "이름", "ADDRESS": "상세 주소", "SCHOOL": "학교명", "BIRTH": "생년월일"}


def load(path):
    rows = []
    for i, line in enumerate(open(path, encoding="utf-8")):
        if line.strip():
            r = json.loads(line)
            r.setdefault("id", i)
            rows.append(r)
    return rows


def strip(t, a, b):
    while a < b and t[a].isspace():
        a += 1
    while b > a and t[b - 1].isspace():
        b -= 1
    return a, b


def score(gold, pred):
    P = {r["id"]: r.get("spans", []) for r in pred}
    missing = [r["id"] for r in gold if r["id"] not in P]
    if missing:
        raise SystemExit(f"예측 파일에 없는 id {len(missing)}개 (예: {missing[:3]})")
    c = {ty: dict(gold=0, found=0, pred=0, ok=0, strict=0) for ty in TYPES}
    neg_sent = neg_fa = 0
    by_kind = defaultdict(lambda: [0, 0])     # 종류별 [문장 수, 경고 뜬 문장 수] (개인정보 없는 문장)
    by_sit = defaultdict(lambda: [0, 0])      # 상황별 [정답 수, 찾음]
    errs = []
    for r in gold:
        t = r["text"]
        G = [(g["type"], *strip(t, g["start"], g["end"])) for g in r["spans"] if g["type"] in TYPES]
        CO = [strip(t, g["start"], g["end"]) for g in r["spans"] if g["type"] == "COMPANY"]
        Pr = [(s["type"], *strip(t, s["start"], s["end"])) for s in P[r["id"]] if s["type"] in TYPES]
        Pr = [p for p in Pr if p[1] < p[2] and not any(p[1] < b and p[2] > a for a, b in CO)]
        gs = set(G)
        for ty, a, b in G:
            cov = set()
            for pt, pa, pb in Pr:
                if pt == ty:
                    cov.update(range(pa, pb))
            hit = all(i in cov for i in range(a, b) if not t[i].isspace())
            c[ty]["gold"] += 1; c[ty]["found"] += hit
            by_sit[r.get("situation", "")][0] += 1; by_sit[r.get("situation", "")][1] += hit
            if not hit:
                errs.append(("놓침", r["id"], ty, t[a:b], t))
        for ty, a, b in Pr:
            ok = any(gt == ty and a < gb and b > ga for gt, ga, gb in G)
            c[ty]["pred"] += 1; c[ty]["ok"] += ok; c[ty]["strict"] += (ty, a, b) in gs
            if not ok:
                errs.append(("헛경고", r["id"], ty, t[a:b], t))
        if not G:
            neg_sent += 1; neg_fa += bool(Pr)
            k = by_kind[r.get("kind", "")]; k[0] += 1; k[1] += bool(Pr)
    return c, (neg_sent, neg_fa), dict(by_kind), dict(by_sit), errs


def prf(found, gold, ok, pred, strict):
    R = found / gold if gold else 0.0
    Pp = ok / pred if pred else 0.0
    F = 2 * R * Pp / (R + Pp) if R + Pp else 0.0
    sR = strict / gold if gold else 0.0
    sP = strict / pred if pred else 0.0
    sF = 2 * sR * sP / (sR + sP) if sR + sP else 0.0
    return R, Pp, F, sF


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("gold")
    ap.add_argument("preds", nargs="+")
    ap.add_argument("--names", help="쉼표로 구분한 모델 이름 (기본: 파일 이름)")
    ap.add_argument("--errors", action="store_true", help="놓침·헛경고 문장 목록 출력")
    ap.add_argument("--json", help="결과를 json으로 저장")
    a = ap.parse_args()
    gold = load(a.gold)
    names = a.names.split(",") if a.names else [Path(p).stem for p in a.preds]
    out = {}
    print(f"정답: {a.gold} ({len(gold)}문장)")
    for name, pp in zip(names, a.preds):
        c, (ns, nf), by_kind, by_sit, errs = score(gold, load(pp))
        tot = {k: sum(c[ty][k] for ty in TYPES) for k in ["gold", "found", "pred", "ok", "strict"]}
        print(f"\n== {name} ({pp})")
        print(f"{'항목':8s} {'정답':>5s} {'재현율':>7s} {'정밀도':>7s} {'F1':>6s} {'엄격F1':>7s}")
        res = {}
        for ty, cc in [(ty, c[ty]) for ty in TYPES] + [("전체", tot)]:
            R, Pp, F, sF = prf(cc["found"], cc["gold"], cc["ok"], cc["pred"], cc["strict"])
            res[ty] = dict(**cc, recall=R, precision=Pp, f1=F, strict_f1=sF)
            print(f"{KO.get(ty, ty):8s} {cc['gold']:5d} {R*100:7.1f} {Pp*100:7.1f} {F:6.3f} {sF:7.3f}")
        print(f"놓침 {tot['gold']-tot['found']} / 헛경고 {tot['pred']-tot['ok']}")
        if ns:
            print(f"문장 헛경고율: 개인정보 없는 {ns}문장 중 {nf}문장 ({nf/ns*100:.1f}%)")
        if any(k for k in by_kind):
            print("  종류별 (개인정보 없는 문장):", ", ".join(f"{k} {v[1]}/{v[0]}" for k, v in sorted(by_kind.items())))
        if any(k for k in by_sit):
            print("  상황별 찾음:", ", ".join(f"{k} {v[1]}/{v[0]}" for k, v in sorted(by_sit.items())))
        if a.errors:
            for e in errs:
                print(f"  [{e[0]}] {e[1]} {KO[e[2]]} '{e[3]}' | {e[4]}")
        out[name] = dict(types=res, sent_fa=[nf, ns], by_kind=by_kind, by_situation=by_sit)
    if a.json:
        json.dump(out, open(a.json, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
