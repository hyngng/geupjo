"""확장(자바스크립트)으로 옮길 L2 추론 과정의 참고 구현 (docs/model-handoff.md).
외부 토크나이저 라이브러리 없이 tokenizer.json만 쓴다.
1) BertNormalizer(clean_text, 한자 앞뒤 띄우기, 소문자 변환 없음) 2) BertPreTokenizer(공백·문장부호로 나눔)
3) WordPiece(최장 일치, "##", 실패 시 [UNK]) 4) [CLS] ... [SEP], 최대 128토큰 5) ONNX 6) BIO 디코딩 7) 후처리
"""
import json, re, sys, unicodedata
import numpy as np, onnxruntime as ort

class Tok:
    def __init__(self, path):
        t = json.load(open(path, encoding="utf-8"))
        self.vocab = t["model"]["vocab"]; self.unk = self.vocab["[UNK]"]
        self.cls, self.sep = self.vocab["[CLS]"], self.vocab["[SEP]"]
        self.max_len = 128

    @staticmethod
    def _is_punct(ch):
        cp = ord(ch)
        if 33 <= cp <= 47 or 58 <= cp <= 64 or 91 <= cp <= 96 or 123 <= cp <= 126:
            return True
        return unicodedata.category(ch).startswith("P")

    @staticmethod
    def _is_cjk(cp):
        return (0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF or 0x20000 <= cp <= 0x2A6DF or 0x2A700 <= cp <= 0x2B73F
                or 0x2B740 <= cp <= 0x2B81F or 0x2B820 <= cp <= 0x2CEAF or 0xF900 <= cp <= 0xFAFF or 0x2F800 <= cp <= 0x2FA1F)

    def words(self, text):
        """(단어, 시작, 끝) 목록. 위치는 원래 글 기준."""
        out, cur, start = [], "", None
        def flush(end):
            nonlocal cur, start
            if cur:
                out.append((cur, start, end))
            cur, start = "", None
        for i, ch in enumerate(text):
            cp = ord(ch)
            if cp == 0 or cp == 0xFFFD or (unicodedata.category(ch) in ("Cc", "Cf") and ch not in "\t\n\r"):
                flush(i); continue                     # clean_text: 제어 문자 제거
            if ch.isspace():
                flush(i); continue
            if self._is_punct(ch) or self._is_cjk(cp):
                flush(i); out.append((ch, i, i + 1)); continue
            if start is None:
                start = i
            cur += ch
        flush(len(text))
        return out

    def encode(self, text):
        ids, offs = [self.cls], [(0, 0)]
        for w, s, e in self.words(text):
            if len(w) > 100:
                pieces = [(self.unk, s, e)]
            else:
                pieces, i, bad = [], 0, False
                while i < len(w):
                    j = len(w); found = None
                    while j > i:
                        sub = w[i:j] if i == 0 else "##" + w[i:j]
                        if sub in self.vocab:
                            found = sub; break
                        j -= 1
                    if found is None:
                        bad = True; break
                    pieces.append((self.vocab[found], s + i, s + j)); i = j
                if bad:
                    pieces = [(self.unk, s, e)]
            for tid, a, b in pieces:
                ids.append(tid); offs.append((a, b))
        ids, offs = ids[:self.max_len - 1], offs[:self.max_len - 1]    # 128토큰에서 자름 (오른쪽)
        ids.append(self.sep); offs.append((0, 0))
        return ids, offs

    def tokens(self, ids):
        inv = {v: k for k, v in self.vocab.items()}
        return [inv[i] for i in ids]

LABELS = ["O", "B-NAME", "I-NAME", "B-ADDRESS", "I-ADDRESS", "B-SCHOOL", "I-SCHOOL", "B-COMPANY", "I-COMPANY", "B-BIRTH", "I-BIRTH"]

def decode(pred, probs, offs):
    spans, cur = [], None
    for lab_id, p, (s, e) in zip(pred, probs, offs):
        if s == e:
            continue                                   # [CLS], [SEP]
        lab = LABELS[lab_id]
        if lab == "O":
            if cur: spans.append(cur); cur = None
            continue
        bi, typ = lab.split("-", 1)
        if bi == "B" or cur is None or cur["type"] != typ:
            if cur: spans.append(cur)
            cur = {"start": s, "end": e, "type": typ, "_p": [p]}
        else:
            cur["end"] = e; cur["_p"].append(p)
    if cur: spans.append(cur)
    for sp in spans:
        sp["confidence"] = round(float(np.mean(sp.pop("_p"))), 3)   # 구간 토큰들의 최고 확률 평균
    return spans

# ---- 후처리 (model/scripts/postprocess.py와 같음: 직장명 버리기, 생년월일 조사 자르기, 단어·숫자 경계, 문맥 규칙)
WORD = re.compile(r"[가-힣A-Za-z0-9]")
PARTICLES = ["이에요", "이야", "이다", "이고", "이라", "이요", "인데", "예요", "까지", "부터",
             "에서", "이", "가", "은", "는", "을", "를", "에", "도", "만", "요"]
_P = "|".join(sorted(set(PARTICLES), key=len, reverse=True))
BIRTH_TRIM = re.compile(rf"^(.*(?:일|\d\.?))(?:{_P})$")
DROP_TYPES = {"COMPANY"}

def refine(text, spans):
    out = []
    for s in spans:
        if s["type"] in DROP_TYPES:
            continue
        if s["type"] == "BIRTH":
            m = BIRTH_TRIM.match(text[s["start"]:s["end"]])
            if m and re.search(r"\d", m.group(1)):
                s = {**s, "end": s["start"] + len(m.group(1))}
        a, b = s["start"], s["end"]
        if a > 0 and WORD.match(text[a - 1]):
            continue
        if b < len(text) and text[b - 1].isdigit() and text[b].isdigit():
            continue
        out.append(s)
    return context_rules(text, out)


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


class Model:
    def __init__(self, d):
        self.tok = Tok(f"{d}/tokenizer.json")
        self.sess = ort.InferenceSession(f"{d}/model.onnx", providers=["CPUExecutionProvider"])

    def predict(self, text, raw=False):
        ids, offs = self.tok.encode(text)
        x = np.array([ids], dtype=np.int64)
        logits = self.sess.run(["logits"], {"input_ids": x, "attention_mask": np.ones_like(x)})[0][0]
        e = np.exp(logits - logits.max(-1, keepdims=True)); pr = e / e.sum(-1, keepdims=True)
        spans = decode(pr.argmax(-1), pr.max(-1), offs)
        return spans if raw else refine(text, spans)


if __name__ == "__main__":
    # 사용: python model/scripts/ref_infer.py <모델 폴더(model.onnx, tokenizer.json)> "검사할 문장" ...
    model = Model(sys.argv[1])
    for text in sys.argv[2:]:
        ids, offs = model.tok.encode(text)
        print(text)
        print("  토큰:", list(zip(model.tok.tokens(ids), offs)))
        print("  후처리 전:", [(text[s["start"]:s["end"]], s["type"], s["start"], s["end"]) for s in model.predict(text, raw=True)])
        print("  최종:", [(text[s["start"]:s["end"]], s["type"], s["start"], s["end"], s["confidence"]) for s in model.predict(text)])
