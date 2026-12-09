"""도로명주소 주소DB(전체분)에서 주소 증강에 쓸 '이름 목록'만 뽑는다.

입력: model/data/juso/<YYYYMM>_주소DB_전체분.zip  (행정안전부, 공공데이터포털 15050417)
출력: model/data/juso/names.json  (저장소에 올리지 않음)

뽑는 것 (번호는 뽑지 않는다)
  regions  시도 + 시군구 쌍           (개선_도로명코드_전체분.txt)
  roads    도로명                      (개선_도로명코드_전체분.txt)
  dongs    법정동 이름 ("~동")         (개선_도로명코드_전체분.txt)
  apts     공동주택 이름               (부가정보_*.txt, 공동주택여부 = 1)

주의
  - 실제 도로명 + 실제 건물번호 + 실제 아파트 이름을 묶으면 실제 주소가 된다.
    그래서 이름만 뽑고, 번호·동호수는 증강 스크립트에서 무작위로 붙인다.
  - 주소 평가 세트(make_address_trap_eval.py)에 쓴 이름은 뺀다. (외워서 맞히는 것을 막기 위해)
  - 이름마다 해시로 train(90%) / holdout(10%)을 나눈다. holdout은 학습에 쓰지 않고,
    나중에 "처음 보는 실제 이름" 평가를 만들 때 쓴다.

실행: python model/scripts/extract_juso_names.py [--zip 경로]
"""
import argparse, glob, hashlib, io, json, re, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import make_address_trap_eval as ev  # 평가 세트의 이름 목록

HANGUL_NAME = re.compile(r"^[가-힣0-9A-Za-z ]+$")


def entries(z):
    """zip 안 파일 이름(cp949로 저장된 경우 복원) -> ZipInfo"""
    out = {}
    for i in z.infolist():
        n = i.filename
        if not (i.flag_bits & 0x800):
            try:
                n = n.encode("cp437").decode("cp949")
            except (UnicodeEncodeError, UnicodeDecodeError):
                pass
        out[n] = i
    return out


def lines(z, info):
    with z.open(info) as f:
        for line in io.TextIOWrapper(f, encoding="cp949", errors="replace"):
            yield line.rstrip("\r\n").split("|")


def split(name):
    return "holdout" if int(hashlib.md5(name.encode("utf-8")).hexdigest(), 16) % 10 == 0 else "train"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", default=None)
    a = ap.parse_args()
    zpath = a.zip or sorted(glob.glob(str(ROOT / "data" / "juso" / "*주소DB_전체분.zip")))[-1]
    z = zipfile.ZipFile(zpath)
    ent = entries(z)

    eval_names = set(ev.ROADS) | set(ev.APTS) | set(ev.DONGS) | {r.split()[-1] for r in ev.REGIONS} \
        | {x.replace(" ", "") for x in ev.ADMIN} | set(ev.PLACES)

    regions, roads, dongs = set(), set(), set()
    road_file = next(n for n in ent if n.startswith("개선_도로명코드"))
    for c in lines(z, ent[road_file]):
        if len(c) < 9:
            continue
        road, sido, sigungu, emd = c[1].strip(), c[4].strip(), c[6].strip(), c[8].strip()
        if sido:
            regions.add((sido, sigungu))
        if re.fullmatch(r"[가-힣0-9]+(로|길)", road) and 2 <= len(road) <= 12:
            roads.add(road)
        if re.fullmatch(r"[가-힣0-9]+동", emd) and 2 <= len(emd) <= 6:
            dongs.add(emd)

    apts = set()
    for n in ent:
        if not n.startswith("부가정보_"):
            continue
        for c in lines(z, ent[n]):
            if len(c) < 9 or c[8] != "1":
                continue
            name = re.sub(r"\s+", " ", (c[7] or c[6]).strip())
            if not (2 <= len(name) <= 15 and HANGUL_NAME.match(name) and re.search(r"[가-힣]", name)):
                continue
            # "101동", "대농연립나동", "하이빌3호"처럼 건물 이름에 동·호·층 표시가 붙은 것은 뺀다
            # (증강에서 동호수를 따로 붙이므로 "OO나동 101동 502호"처럼 겹치게 됨)
            if re.search(r"(동|호|층)$", name) or re.search(r"\d+(동|호|층)", name):
                continue
            apts.add(name)

    def pack(items, key=lambda x: x):
        out = {"train": [], "holdout": []}
        for x in sorted(items):
            k = key(x)
            if k in eval_names:
                continue
            out[split(k)].append(x)
        return out

    result = {
        "source": Path(zpath).name,
        "regions": pack(regions, key=lambda x: " ".join(x)),
        "roads": pack(roads),
        "dongs": pack(dongs),
        "apts": pack(apts),
    }
    result["regions"] = {k: [list(x) for x in v] for k, v in result["regions"].items()}
    out = ROOT / "data" / "juso" / "names.json"
    out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    print("저장:", out)
    for k in ("regions", "roads", "dongs", "apts"):
        print(f"  {k}: train {len(result[k]['train'])}, holdout {len(result[k]['holdout'])}")
    print("  평가 세트와 겹쳐서 뺀 이름 후보:", len(eval_names))


if __name__ == "__main__":
    main()
