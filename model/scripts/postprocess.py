"""모델이 찾은 구간을 다듬는 후처리.

규칙 0 (자르기): 생년월일 구간 끝에 붙은 조사를 잘라낸다. 구간은 버리지 않는다.
  예: "2003년 5월 12일이" -> "2003년 5월 12일"
  좁은 규칙: "…일 + 조사 목록" 또는 "…숫자/점 + 조사 목록" 꼴일 때만 자르고,
  자른 뒤 숫자가 남지 않으면 원래 구간을 그대로 둔다. (애매하면 건드리지 않음)

규칙: 단어 한가운데에서 시작하거나 숫자 중간에서 끊기는 구간은 버린다.
근거: KDPII 정답 3,856개 중 단어 중간에서 시작하는 것은 7개뿐이고,
      숫자 중간에서 끝나는 것은 0개다. (예: "부르조아"의 "조", "977대대"의 "97")
조사는 단어 뒤에 붙으므로 "끝"이 단어 중간인 구간은 버리지 않는다. (예: "서희가"의 "서희")

규칙 2 (출력 종류): DROP_TYPES에 있는 종류는 사용자에게 보여 주지 않으므로 버린다.
  2026-12-09 팀 결정으로 직장명(COMPANY)은 나중에 다시 고려하기로 하고 지금은 버린다.
  모델은 그대로 직장명을 찾으므로, 되살리려면 DROP_TYPES에서 빼기만 하면 된다.
  (docs/workplace-name-discussion.md "결정")
"""
import re

WORD = re.compile(r"[가-힣A-Za-z0-9]")
PARTICLES = ["이에요", "이야", "이다", "이고", "이라", "이요", "인데", "예요", "까지", "부터",
             "에서", "이", "가", "은", "는", "을", "를", "에", "도", "만", "요"]
_P = "|".join(sorted(set(PARTICLES), key=len, reverse=True))
BIRTH_TRIM = re.compile(rf"^(.*(?:일|\d\.?))(?:{_P})$")
DROP_TYPES = {"COMPANY"}


def trim_birth_particle(text, span):
    if span["type"] != "BIRTH":
        return span
    form = text[span["start"]:span["end"]]
    m = BIRTH_TRIM.match(form)
    if not m or not re.search(r"\d", m.group(1)):
        return span
    return {**span, "end": span["start"] + len(m.group(1))}


def refine_spans(text, spans, drop_types=DROP_TYPES):
    out = []
    for s in spans:
        if s["type"] in drop_types:
            continue  # 출력하지 않는 종류 (규칙 2)
        s = trim_birth_particle(text, s)
        a, b = s["start"], s["end"]
        if a > 0 and WORD.match(text[a - 1]):
            continue  # 단어 중간에서 시작
        last = text[b - 1]
        if b < len(text) and last.isdigit() and text[b].isdigit():
            continue  # 숫자가 중간에서 끊김
        out.append(s)
    return out


def _test():
    t = "우리 부르조아가 977대대에서 서희가 왔다"
    sp = [{"start": t.index("조"), "end": t.index("조") + 1, "type": "NAME"},
          {"start": t.index("97"), "end": t.index("97") + 2, "type": "BIRTH"},
          {"start": t.index("서희"), "end": t.index("서희") + 2, "type": "NAME"}]
    got = refine_spans(t, sp)
    assert [(x["start"], x["end"]) for x in got] == [(sp[2]["start"], sp[2]["end"])], got


def _test_drop():
    t = "김민수 과장은 한빛상사에 다녀요"
    sp = [{"start": 0, "end": 3, "type": "NAME"}, {"start": 8, "end": 12, "type": "COMPANY"}]
    assert [x["type"] for x in refine_spans(t, sp)] == ["NAME"]
    assert [x["type"] for x in refine_spans(t, sp, drop_types=set())] == ["NAME", "COMPANY"]   # 되살리기


def _test_trim():
    cases = {
        "2003년 5월 12일이에요": "2003년 5월 12일",
        "2003년 5월 12일이": "2003년 5월 12일",
        "2003년 5월 12일은": "2003년 5월 12일",
        "2003.5.12는": "2003.5.12",
        "2003년 5월 12일": "2003년 5월 12일",       # 그대로
        "98년생": "98년생",                          # 그대로
        "980512": "980512",                          # 그대로
        "2003-05-12": "2003-05-12",                  # 그대로
        "일이": "일이",                              # 숫자가 없으면 그대로
    }
    for form, want in cases.items():
        t = "x " + form
        got = trim_birth_particle(t, {"start": 2, "end": len(t), "type": "BIRTH"})
        assert t[got["start"]:got["end"]] == want, (form, t[got["start"]:got["end"]])
    # 다른 종류는 건드리지 않음
    t = "서희가"
    assert trim_birth_particle(t, {"start": 0, "end": 3, "type": "NAME"})["end"] == 3


if __name__ == "__main__":
    _test(); _test_trim(); _test_drop(); print("ok")
