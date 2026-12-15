import json, re, random
from pathlib import Path
from collections import Counter

def load(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))
def save(path, data):
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
def validate(data, count, excluded):
    assert len(data) == count
    sentences = [x['sentence'] for x in data]
    assert len(set(sentences)) == count and not set(sentences) & excluded
    for i, x in enumerate(data):
        rebuilt = make_company_sample(i, x['sentence'], [(v['begin'], v['end']) for v in x['PII_set']])
        for k in ('PII_set','sent_seq','labelling_seq'):
            assert rebuilt[k] == x[k], (x['sent_idx'], k)
def has_batchim(word):
    if not word:
        return False

    last = ord(word[-1])

    if 0xAC00 <= last <= 0xD7A3:
        return (last - 0xAC00) % 28 != 0

    return None


def fix_suffix(company, suffix):

    batchim = has_batchim(company)

    if batchim is None:
        return suffix

    pairs = [
        ("이야", "야"),
        ("이에요", "예요"),
        ("이라고", "라고"),
        ("이래", "래"),
        ("이랑", "랑"),
        ("은", "는"),
        ("이", "가"),
        ("을", "를"),
        ("과", "와")
    ]

    for a, b in pairs:
        for ending in sorted([a, b], key=len, reverse=True):
            if suffix.startswith(ending):
                return (
                    (a if batchim else b)
                    + suffix[len(ending):]
                )

    return suffix



def make_company_sample(idx, sentence, spans):

    labels = ["O"] * len(sentence)
    pii_set = []

    for start, end in sorted(spans):

        assert 0 <= start < end <= len(sentence)
        assert all(x == "O" for x in labels[start:end])

        company = sentence[start:end]

        pii_set.append({
            "begin": start,
            "end": end,
            "form": company,
            "id": len(pii_set),
            "label": "OG_WORKPLACE"
        })

        labels[start] = "B-OG_WORKPLACE"

        for i in range(start + 1, end):
            labels[i] = "I-OG_WORKPLACE"

    return {
        "sent_idx": f"AUG_COMPANY_{idx:05d}",
        "sentence": sentence,
        "PII_set": pii_set,
        "sent_seq": list(sentence),
        "labelling_seq": labels
    }
def render_single(template, company, positive=True):

    prefix, suffix = template.split("{company}", 1)

    suffix = fix_suffix(company, suffix)

    sentence = prefix + company + suffix

    start = len(prefix)
    end = start + len(company)

    spans = [(start, end)] if positive else []

    return sentence, spans
def render_mixed(template, positive, negative):

    parts = re.split(
        r"(\{positive\}|\{negative\})",
        template
    )

    sentence = ""
    spans = []

    for i, part in enumerate(parts):

        if part in ["{positive}", "{negative}"]:

            company = (
                positive if part == "{positive}"
                else negative
            )

            start = len(sentence)
            sentence += company
            end = len(sentence)

            if part == "{positive}":
                spans.append((start, end))

            if i + 1 < len(parts):
                parts[i + 1] = fix_suffix(
                    company, parts[i + 1]
                )

        else:
            sentence += part

    return sentence, spans
test_groups = {
    "실제 직장 소속": [
        ("나는 당근에서 일해.", ["당근"]),
        ("우리 언니는 토스 다녀.", ["토스"]),
        ("저는 삼성전자에서 근무합니다.", ["삼성전자"]),
        ("이번에 네이버에 입사했어.", ["네이버"]),
        ("아빠는 현대자동차 직원이야.", ["현대자동차"]),
        ("나 카카오로 이직했어.", ["카카오"]),
        ("예전에 쿠팡에서 일했어.", ["쿠팡"]),
        ("친구가 배달의민족에 다녀.", ["배달의민족"]),
        ("저는 에이원 소속입니다.", ["에이원"]),
        ("우리 엄마는 국민은행에서 근무해.", ["국민은행"])
    ],

    "서비스 이용 및 일반 명사": [
        ("나는 당근을 먹었어.", []),
        ("토스로 송금했어.", []),
        ("삼성전자 제품을 구매했어.", []),
        ("네이버에서 검색했어.", []),
        ("현대자동차에서 만든 차를 샀어.", []),
        ("카카오로 메시지를 보냈어.", []),
        ("쿠팡에서 주문했어.", []),
        ("배달의민족으로 치킨 시켰어.", []),
        ("집에서 일하고 있어.", []),
        ("국민은행에서 적금을 가입했어.", [])
    ],

    "기업 단순 언급": [
        ("당근의 매출이 궁금해.", []),
        ("토스 직원들의 평균 연봉은 얼마야?", []),
        ("삼성전자 주가 알려줘.", []),
        ("네이버 직원은 몇 명이야?", []),
        ("현대자동차의 복지제도를 알려줘.", []),
        ("카카오 본사 앞에서 만나자.", []),
        ("쿠팡의 기업 전망은 어때?", []),
        ("배달의민족 광고를 봤어.", []),
        ("에이원이라는 회사 알아?", []),
        ("국민은행 채용 공고 알려줘.", [])
    ],

    "취업 희망 및 지원": [
        ("당근에 취업하고 싶어.", []),
        ("토스에 지원할 예정이야.", []),
        ("삼성전자 면접을 준비하고 있어.", []),
        ("네이버에 입사하고 싶어.", []),
        ("현대자동차에 지원했어.", []),
        ("카카오 취업을 목표로 공부해.", []),
        ("쿠팡에 이력서를 제출했어.", []),
        ("배달의민족 채용에 관심 있어.", []),
        ("에이원 면접에서 떨어졌어.", []),
        ("국민은행 취업을 준비하고 있어.", [])
    ],

    "부정 표현 및 복합 문맥": [
        ("나는 삼성전자 직원이 아니야.", []),
        ("네이버에서 일하는 게 아니야.", []),
        ("카카오에 지원했지만 입사하지 못했어.", []),
        ("토스에서 일하는 친구에게 토스로 송금했어.", ["토스"]),
        ("당근에서 일하면서 당근을 자주 먹어.", ["당근"]),
        ("네이버가 아니라 카카오에 다녀.", ["카카오"]),
        ("삼성전자에 지원했지만 현대자동차에 입사했어.", ["현대자동차"]),
        ("쿠팡에서 주문하고 국민은행에서 근무해.", ["국민은행"]),
        ("나는 토스에 다니고 언니는 네이버에 다녀.", ["토스", "네이버"]),
        ("삼성전자 주식을 샀고 나는 에이원에서 일해.", ["에이원"])
    ]
}

print("전체 테스트 문장 수:",
      sum(len(v) for v in test_groups.values()))