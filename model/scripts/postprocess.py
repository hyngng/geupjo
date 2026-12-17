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

규칙 3 (문맥 규칙, 2026-12-17): 아래 context_rules 설명 참고. 웹 입력 평가(v2)에서 학교명을 주소로 잘못 표시하는 문제
  (정답 학교명 100개 중 22개)와 주소 뒤 이름을 주소로 잡는 문제를 줄인다. refine_spans의 마지막 단계로 적용한다.
  먼저 구간 넓히기(extend_span, 12-17)로 성 한 글자만 잡은 이름, "서강대"처럼 끊긴 학교 정식 이름을 넓힌다.
  끄려면 refine_spans(..., context=False).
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


def refine_spans(text, spans, drop_types=DROP_TYPES, context=True):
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
    return context_rules(text, out) if context else out


# ---- 규칙 3 (문맥 규칙, 2026-12-17): 숫자 없는 주소 예측과 장소로 쓰인 학교명 정리
SCHOOL_END = re.compile(r"(대학교|대학|대|고등학교|고교|고|중학교|중|초등학교|초|학교|과학고|외고|예고|여고|여중|부고)$")
PLACE_AFTER = re.compile(r"^[가-힣]*\s*(?:[가-힣]+캠퍼스\s*)?(?:근처|앞(?!으로)|정문|후문|입구|역(?=$|[^가-힣]|에|으로|로|쪽|까지|앞|근처|이|은|을|도|서|부터)|사거리|건너편|맞은편|옆|[가-힣]*정류장|정류소|[가-힣]*병원|[가-힣]*의료원|대교)")
GENERIC_SCHOOL = re.compile(r"^(?:[가-힣]{1,2}\s+)?(?:대학교|대학|대학원|초등학교|중학교|고등학교|학교)$|^[가-힣]+캠퍼스$")
SURNAME2 = ("남궁", "황보", "제갈", "선우", "독고", "사공", "서문", "동방")
SURNAME1 = set("김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예봉경사부피")


BUILDING_END = re.compile(r"(타워|빌딩|센터|프라자|플라자|아파트|빌라|맨션|오피스텔|타운|하우스|캐슬|파크|마을|단지|스퀘어|몰|관)$")


def _looks_name(v):
    if not re.fullmatch(r"[가-힣]{2,4}", v) or BUILDING_END.search(v):
        return False
    return (v[:2] in SURNAME2 and len(v) >= 3) or v[0] in SURNAME1


# ---- 규칙 3-0 (구간 넓히기, 2026-12-17): 모델이 이름·학교명을 짧게 끊어 잡은 경우 단어 끝까지 넓힌다
SCHOOL_COMPLETE = [("대", "학교"), ("고", "등학교"), ("중", "학교"), ("초", "등학교"), ("대학", "교")]
NAME_STOP2 = set("이가은는을를의도만랑와과야아께에씨님")
TITLE_AFTER = re.compile(r"(팀장|과장|대리|부장|차장|사장|사원|주임|선생|교수|이사|전무|상무|실장|원장|선배|후배|회장|국장|소장|반장|기사|씨|님)")


def extend_span(text, s):
    """이름: 성 한 글자만 잡았으면 이어진 한글 단어에서 3글자(두 글자 성이면 최대 4글자)까지 넓힌다. 뒤가 직함이면 넓히지 않는다.
    학교명(숫자 없는 주소 포함): "서강대"+"학교", "경기고"+"등학교"처럼 이어지면 정식 이름 끝까지 넓힌다."""
    v = text[s["start"]:s["end"]]
    if s["type"] == "NAME" and len(v) == 1:
        m = re.match(r"[가-힣]+", text[s["start"]:])
        w = m.group(0) if m else v
        if w[:2] in SURNAME2 and len(w) >= 3:
            return {**s, "end": s["start"] + min(len(w), 4)}
        if v not in SURNAME1 or TITLE_AFTER.match(w[1:]):
            return s
        if len(w) >= 3:
            return {**s, "end": s["start"] + 3}
        if len(w) == 2 and w[1] not in NAME_STOP2:
            return {**s, "end": s["start"] + 2}
        return s
    if s["type"] in ("SCHOOL", "ADDRESS") and not re.search(r"\d", v):
        for end, rest in SCHOOL_COMPLETE:
            if v.endswith(end) and text.startswith(rest, s["end"]):
                return {**s, "end": s["end"] + len(rest)}
    return s


def context_rules(text, spans):
    """refine 뒤에 적용. 먼저 extend_span으로 짧게 끊긴 이름·학교명을 넓힌 뒤 아래 a)~d)를 적용한다. 근거: 상세 주소는 숫자가 있어야 한다(12-09 팀 기준), 장소로 쓰인 학교는 표시하지 않는다.
    a) 숫자 있는 주소 뒤에 오는 숫자 없는 '주소'가 성씨로 시작하는 한글 2~4글자면 이름으로 바꾼다. ("미리내길 5 한도현")
    b) 숫자 있는 주소 바로 옆(공백만 사이)에 붙은 숫자 없는 '주소'는 건물명으로 보고 둔다. ("포스코타워 21층")
    c) 그 밖의 숫자 없는 '주소'는 학교 꼴(대·고·중·초…)로 끝나고 단어 중간에서 끊기지 않으면 학교명으로, 아니면 버린다.
    d) 학교명 뒤에 장소 말(근처·앞·정문·역·정류장·병원 등, '앞으로'는 제외)이 오거나 고유 이름 없는 일반명사면 버린다."""
    def tx(x):
        return text[x["start"]:x["end"]]

    def has_digit(x):
        return bool(re.search(r"\d", tx(x)))

    spans = [extend_span(text, s) for s in spans]                # 0) 구간 넓히기
    num_addr = [o for o in spans if o["type"] == "ADDRESS" and has_digit(o)]

    def touching(s, after_only=False):
        for o in num_addr:
            if o["start"] >= s["end"] and o["start"] - s["end"] <= 2 and not text[s["end"]:o["start"]].strip():
                return True
            if not after_only and o["end"] <= s["start"] and s["start"] - o["end"] <= 2 and not text[o["end"]:s["start"]].strip():
                return True
        return False

    out = []
    for s in spans:
        v = tx(s).strip()
        if s["type"] == "ADDRESS" and not has_digit(s):
            digit_next = re.match(r"\s*\d", text[s["end"]:s["end"] + 3])   # "안랩타워 6층"처럼 뒤에 숫자가 오면 건물명
            if any(o["end"] <= s["start"] for o in num_addr) and not touching(s, after_only=True) and not digit_next and _looks_name(v):
                out.append({**s, "type": "NAME"})           # a)
                continue
            if touching(s):
                out.append(s)                                  # b)
                continue
            mid_word = s["end"] < len(text) and re.match(r"[가-힣]", text[s["end"]])
            if not (SCHOOL_END.search(v) and len(v) >= 2 and not mid_word):
                continue                                       # c) 버림
            s = {**s, "type": "SCHOOL"}                        # c) 학교명으로
        if s["type"] == "SCHOOL" and (PLACE_AFTER.match(text[s["end"]:s["end"] + 20]) or GENERIC_SCHOOL.match(v)):
            continue                                           # d)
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


def _test_context():
    def run(t, items):
        sp = [{"start": t.index(v), "end": t.index(v) + len(v), "type": ty} for v, ty in items]
        return [(t[x["start"]:x["end"]], x["type"]) for x in context_rules(t, sp)]
    # a) 주소 뒤 이름
    assert run("착불로 보내주세요 솔내길 7 박도윤", [("솔내길 7", "ADDRESS"), ("박도윤", "ADDRESS")]) == [("솔내길 7", "ADDRESS"), ("박도윤", "NAME")]
    assert run("주소는 판교로 22 누리타워 6층입니다", [("판교로 22", "ADDRESS"), ("누리타워", "ADDRESS")])[1] != ("누리타워", "NAME")
    assert run("주소는 판교로 22 안솔 6층입니다", [("판교로 22", "ADDRESS"), ("안솔", "ADDRESS")])[1] != ("안솔", "NAME")
    # b) 건물명 + 층
    assert run("주소는 한빛대로 10 누리타워 9층입니다", [("한빛대로 10", "ADDRESS"), ("누리타워", "ADDRESS"), ("9층", "ADDRESS")]) == \
        [("한빛대로 10", "ADDRESS"), ("누리타워", "ADDRESS"), ("9층", "ADDRESS")]
    # c) 학교를 주소로 잡은 경우 -> 학교명, 학교 꼴이 아니면 버림, 성 '독고'는 단어 중간이라 버림
    assert run("최종학력: 한별대 / 주소: 가람로 5", [("한별대", "ADDRESS"), ("가람로 5", "ADDRESS")]) == [("한별대", "SCHOOL"), ("가람로 5", "ADDRESS")]
    assert run("경기 쪽 주소 가람로 5", [("경기", "ADDRESS"), ("가람로 5", "ADDRESS")]) == [("가람로 5", "ADDRESS")]
    assert run("세대주: 독고윤아 / 주소 가람로 5", [("독고", "ADDRESS"), ("가람로 5", "ADDRESS")]) == [("가람로 5", "ADDRESS")]
    # d) 장소로 쓰인 학교, 일반명사 학교 -> 버림 / 소속은 그대로, '앞으로'는 장소 아님
    assert run("한별대학교 정문 앞에서 봬요", [("한별대", "SCHOOL")]) == []
    assert run("한별초 버스정류장에서 내려", [("한별초", "SCHOOL")]) == []
    assert run("지방 국립 대학교 나왔어요", [("국립 대학교", "SCHOOL")]) == []
    assert run("한별대 역사학과 다녀요", [("한별대", "SCHOOL")]) == [("한별대", "SCHOOL")]   # '역'으로 시작하는 단어는 장소 아님
    assert run("한별대역 3번 출구", [("한별대", "SCHOOL")]) == []
    assert run("한별대 다녀요", [("한별대", "SCHOOL")]) == [("한별대", "SCHOOL")]
    assert run("한별고 앞으로 보내 주세요", [("한별고", "SCHOOL")]) == [("한별고", "SCHOOL")]
    # 0) 구간 넓히기: 성 한 글자 -> 이름 전체, 두 글자 성, 직함 앞은 그대로, 학교 정식 이름
    assert run("수령인 우채영 앞으로", [("우", "NAME")]) == [("우채영", "NAME")]
    assert run("독고민준 님께", [("독", "NAME")]) == [("독고민준", "NAME")]
    assert run("김팀장님께 전달", [("김", "NAME")]) == [("김", "NAME")]
    assert run("출신교: 서강대학교 / 주소: 가람로 5", [("서강대", "ADDRESS"), ("가람로 5", "ADDRESS")]) == [("서강대학교", "SCHOOL"), ("가람로 5", "ADDRESS")]
    assert run("한별고등학교 2학년", [("한별고", "SCHOOL")]) == [("한별고등학교", "SCHOOL")]
    # 숫자 있는 주소, 다른 종류는 건드리지 않음
    assert run("김하늘 생일 1999.1.2", [("김하늘", "NAME"), ("1999.1.2", "BIRTH")]) == [("김하늘", "NAME"), ("1999.1.2", "BIRTH")]


if __name__ == "__main__":
    _test(); _test_trim(); _test_drop(); _test_context(); print("ok")
