"""모델이 찾은 구간을 다듬는 후처리.

규칙: 단어 한가운데에서 시작하거나 숫자 중간에서 끊기는 구간은 버린다.
근거: KDPII 정답 3,856개 중 단어 중간에서 시작하는 것은 7개뿐이고,
      숫자 중간에서 끝나는 것은 0개다. (예: "부르조아"의 "조", "977대대"의 "97")
조사는 단어 뒤에 붙으므로 "끝"이 단어 중간인 구간은 버리지 않는다. (예: "서희가"의 "서희")
"""
import re

WORD = re.compile(r"[가-힣A-Za-z0-9]")


def refine_spans(text, spans):
    out = []
    for s in spans:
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


if __name__ == "__main__":
    _test(); print("ok")
