import argparse
from company_common import *

def main():
    parser = argparse.ArgumentParser()
    for name in ('train','valid','test','pool','output'):
        parser.add_argument('--'+name, required=True)
    parser.add_argument('--augmentation', required=True)
    parser.add_argument('--categories', required=True)
    args = parser.parse_args()
    train_data, valid_data, test_data = [load(getattr(args,k)) for k in ('train','valid','test')]
    pool = load(args.pool)
    train_company_names = pool['train_companies']
    eval_company_names = pool['eval_companies']
    ambiguous_companies = pool['company_groups']['문맥 혼동 기업명']
    company_aug_data = load(args.augmentation)
    existing_sentences = {x['sentence'] for d in (train_data,valid_data,test_data) for x in d}
    diagnostic_sentences = {t for g in test_groups.values() for t,_ in g}
    eval_positive_templates = [
        "요즘 {company}로 출근하고 있어.",
        "제 월급은 {company}에서 나옵니다.",
        "남편이 다니는 회사가 {company}거든요.",
        "이직해서 지금 다니는 곳은 {company}입니다.",
        "누나는 {company}에서 직장 생활을 하고 있어.",
        "제가 몸담고 있는 기업은 {company}입니다.",
        "형이 {company}에서 사무직으로 일하거든.",
        "현재 직장 생활은 {company}에서 하고 있습니다.",
        "내가 출근하는 회사는 {company}야.",
        "아버지께서 {company}에 재직하고 계세요."
    ]

    eval_negative_templates = [
        "{company}에 관한 보고서를 작성해야 해.",
        "{company}의 최근 실적을 알려줄래?",
        "{company}의 대표가 누구인지 궁금해.",
        "{company} 관련 정보를 인터넷에서 찾아봤어.",
        "{company}의 경영 전략을 분석하고 싶어.",
        "{company}의 연혁을 조사하는 중이야.",
        "{company}에서 제공하는 서비스가 궁금해.",
        "{company}의 공식 홈페이지 주소를 알려줘.",
        "{company} 관련 보도자료를 확인했어.",
        "{company}의 주요 사업을 설명해 줘."
    ]

    eval_application_templates = [
        "아직 {company} 최종 합격 발표를 기다리고 있어.",
        "{company}에 입사할 수 있을지 모르겠어.",
        "졸업하면 {company}에 도전해 보려고.",
        "{company}에서 일할 기회가 생기면 좋겠다.",
        "{company} 입사를 희망하는 취업 준비생이야.",
        "{company}에 소속된 사람은 아닙니다.",
        "나는 {company}와 고용 관계가 없어.",
        "친구가 {company}에 지원했지만 불합격했어.",
        "{company}에서 근무한 경력은 없습니다.",
        "{company}에 들어가려다가 포기했어."
    ]

    eval_mixed_templates = [
        "{negative}에 관심은 있지만 현재 직장은 {positive}야.",
        "{negative}의 실적을 조사하는 중이고 나는 {positive}에 재직하고 있어.",
        "동생은 {positive}에서 일하는데 {negative}에도 지원해 볼 거래.",
        "{negative}에서 일한 적은 없고 지금 다니는 곳은 {positive}입니다.",
        "{positive}에서 월급을 받지만 {negative}의 채용 정보도 찾아보고 있어.",
        "{negative}에 입사하고 싶었는데 실제로 취업한 곳은 {positive}야.",
        "남편의 직장은 {positive}이고 {negative} 관련 뉴스를 자주 봐.",
        "{negative}의 기업 정보를 조사했고 제 근무처는 {positive}입니다."
    ]

    print("양성 템플릿:", len(eval_positive_templates))
    print("음성 템플릿:", len(eval_negative_templates))
    print("취업 및 부정 템플릿:", len(eval_application_templates))
    print("복합 템플릿:", len(eval_mixed_templates))
    eval_service_sentences = [
        "카레에 넣을 당근이 부족해.",
        "당근을 잘게 썰어서 볶아 줘.",
        "당근에 안 쓰는 책상을 판매하려고.",
        "당근 거래 상대방이 답장을 안 해.",
        "토스 송금 한도를 변경하고 싶어.",
        "토스에서 이번 달 지출을 확인했어.",
        "토스 알림이 계속 울려.",
        "토스로 더치페이하면 편하겠다.",
        "배민 배달비가 너무 비싸졌어.",
        "배민 리뷰를 어떻게 수정해?",
        "배민으로 주문한 음식이 식어서 왔어.",
        "배달의민족에서 포장 주문도 가능해?",
        "배달의민족 할인 행사가 언제야?",
        "네이버 지도에서 길을 찾고 있어.",
        "네이버 검색 기록을 지우고 싶어.",
        "네이버 블로그에 여행 후기를 작성했어.",
        "카카오 계정이 잠겨서 로그인을 못 해.",
        "카카오 인증서를 발급받으려고.",
        "쿠팡 반품 신청은 어떻게 하는 거야?",
        "쿠팡 와우 멤버십을 해지하고 싶어.",
        "삼성전자 세탁기가 고장 났어.",
        "삼성전자 서비스센터에 방문하려고.",
        "삼성전자 모니터를 추천해 줘.",
        "현대자동차 전기차 가격이 궁금해.",
        "현대자동차에서 출시한 신형 모델을 비교해 줘.",
        "국민은행 앱에서 이체 한도를 확인했어.",
        "국민은행 예금 금리를 비교하고 있어.",
        "국민은행 체크카드를 재발급받으려고.",
        "신한은행에서 환전할 수 있어?",
        "우리은행 모바일 뱅킹이 안 돼.",
        "멜론 재생 목록을 정리하고 있어.",
        "멜론이 잘 익었는지 확인해 줘.",
        "멜론 이용권을 해지하고 싶어.",
        "생크림 대신 크림치즈를 넣어도 돼?",
        "크림에 판매할 신발을 등록했어.",
        "라인으로 사진을 전송했어.",
        "직방에서 전세 매물을 비교하고 있어.",
        "오늘의집에서 침대 후기를 읽었어.",
        "무신사에서 산 바지를 교환하려고.",
        "올리브영에서 살 만한 선크림 추천해 줘.",
        "다이소에서 여행용 공병을 구매했어.",
        "스타벅스 기프티콘 사용 방법을 알려줘.",
        "쏘카 예약 시간을 연장하고 싶어.",
        "야놀자에서 숙소 예약을 취소했어.",
        "여기어때 쿠폰을 적용하고 싶어.",
        "요기요에서 배달 가능한 식당을 찾아줘.",
        "왓챠에서 볼 만한 영화를 추천해 줘.",
        "티빙 구독료가 얼마인지 궁금해.",
        "밀리의서재에서 읽을 책을 골라줘.",
        "번개장터에서 구매한 상품이 도착했어."
    ]

    print("서비스 및 일반 명사 평가 문장:",
          len(eval_service_sentences))
    eval_rng = random.Random(2026)

    company_eval_data = []
    eval_category_counts = Counter()
    eval_categories = {}

    eval_used = (
        set(existing_sentences)
        | set(diagnostic_sentences)
        | {item["sentence"] for item in company_aug_data}
    )

    def add_eval_sample(sentence, spans, category):

        if sentence in eval_used:
            return False

        sample = make_company_sample(
            len(company_eval_data),
            sentence,
            spans
        )

        sample["sent_idx"] = (
            f"EVAL_COMPANY_{len(company_eval_data):05d}"
        )

        company_eval_data.append(sample)
        eval_used.add(sentence)
        eval_category_counts[category] += 1
        eval_categories[sample["sent_idx"]] = category

        return True


    def generate_eval_single(
        names, templates, target, positive, category
    ):

        candidates = [
            (name, template)
            for name in names
            for template in templates
        ]

        eval_rng.shuffle(candidates)

        count = 0

        for name, template in candidates:

            if count >= target:
                break

            sentence, spans = render_single(
                template, name, positive
            )

            if add_eval_sample(sentence, spans, category):
                count += 1

        assert count == target, (category, count)


    # 1. 미학습 기업명 양성·음성
    for name in eval_company_names:

        for templates, positive, category in [
            (eval_positive_templates, True, "미학습 기업명 소속"),
            (eval_negative_templates, False, "미학습 기업명 단순 언급")
        ]:

            shuffled = templates.copy()
            eval_rng.shuffle(shuffled)

            for template in shuffled:

                sentence, spans = render_single(
                    template, name, positive
                )

                if add_eval_sample(sentence, spans, category):
                    break
            else:
                raise ValueError(f"평가 문장 생성 실패: {name}")


    # 2. 주요 기업명 실제 소속
    focus_names = [
        "당근", "토스", "배민", "배달의민족",
        "삼성전자", "네이버", "국민은행",
        "현대자동차", "카카오", "쿠팡"
    ]

    # 기업별 5개씩 균등하게 생성
    for name in focus_names:

        generate_eval_single(
            [name],
            eval_positive_templates,
            5, True, "주요 기업명 실제 소속"
        )


    # 3. 서비스 이용 반례
    for sentence in eval_service_sentences:

        add_eval_sample(
            sentence, [], "서비스 이용 및 일반 명사"
        )


    # 4. 취업 희망 및 부정
    generate_eval_single(
        focus_names,
        eval_application_templates,
        50, False, "취업 희망 및 소속 부정"
    )


    # 5. 복합 문맥
    mixed_count = 0
    attempts = 0

    while mixed_count < 50 and attempts < 2500:

        attempts += 1

        positive = eval_rng.choice(eval_company_names)

        # 일부 문장은 동일 기업명 반복
        if mixed_count < 15:
            negative = positive
        else:
            negative = eval_rng.choice(focus_names)

        template = eval_rng.choice(eval_mixed_templates)

        sentence, spans = render_mixed(
            template, positive, negative
        )

        if add_eval_sample(sentence, spans, "복합 문맥"):
            mixed_count += 1


    print("===== 평가 데이터 생성 결과 =====")

    for category, count in eval_category_counts.items():
        print(f"{category}: {count}개")

    print("\n전체 평가 문장:", len(company_eval_data))

    print("양성 문장:", sum(
        bool(item["PII_set"])
        for item in company_eval_data
    ))

    print("음성 문장:", sum(
        not item["PII_set"]
        for item in company_eval_data
    ))
    def fix_suffix(company, suffix):

        batchim = has_batchim(company)

        if batchim is None:
            return suffix

        # 받침 정보
        jong = (ord(company[-1]) - 0xAC00) % 28

        # '이고'는 받침과 관계없이 유지
        if suffix.startswith("이고"):
            return suffix

        # '으로/로' 처리 (ㄹ 받침 예외 포함)
        for ending in ["으로", "로"]:

            if suffix.startswith(ending):

                corrected = (
                    "으로"
                    if batchim and jong != 8
                    else "로"
                )

                return corrected + suffix[len(ending):]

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

            for ending in sorted(
                [a, b], key=len, reverse=True
            ):

                if suffix.startswith(ending):

                    return (
                        (a if batchim else b)
                        + suffix[len(ending):]
                    )

        return suffix


    print(fix_suffix("소랑건축사사무소", "이고"))
    print(fix_suffix("베스티안병원", "로"))
    print(fix_suffix("삼성전자", "로"))
    print(fix_suffix("서울", "로"))
    suffix_issues = []

    for dataset_name, dataset in [
        ("augmentation", company_aug_data),
        ("evaluation", company_eval_data)
    ]:

        for item in dataset:

            sentence = item["sentence"]

            for pii in item["PII_set"]:

                company = pii["form"]
                suffix = sentence[pii["end"]:]

                corrected = fix_suffix(
                    company, suffix
                )

                # 기존 함수에서 발생한 '이고 → 가고' 오류
                if suffix.startswith("가고 "):
                    corrected = "이고 " + suffix[3:]

                if suffix != corrected:

                    suffix_issues.append({
                        "dataset": dataset_name,
                        "sent_idx": item["sent_idx"],
                        "company": company,
                        "before": sentence,
                        "after": (
                            sentence[:pii["end"]]
                            + corrected
                        )
                    })

    print("조사 및 어미 오류 후보:",
          len(suffix_issues))

    for item in suffix_issues[:30]:

        print("데이터:", item["dataset"])
        print("수정 전:", item["before"])
        print("수정 후:", item["after"])
        print("-" * 40)
    issue_map = {
        item["sent_idx"]: item
        for item in suffix_issues
        if item["dataset"] == "evaluation"
    }

    corrected_count = 0

    for idx, item in enumerate(company_eval_data):

        sent_idx = item["sent_idx"]

        if sent_idx not in issue_map:
            continue

        corrected_sentence = issue_map[sent_idx]["after"]

        spans = [
            (pii["begin"], pii["end"])
            for pii in item["PII_set"]
        ]

        # 기업명 위치가 유지되는지 확인
        for pii in item["PII_set"]:
            assert corrected_sentence[
                pii["begin"]:pii["end"]
            ] == pii["form"]

        corrected_item = make_company_sample(
            idx,
            corrected_sentence,
            spans
        )

        corrected_item["sent_idx"] = sent_idx

        company_eval_data[idx] = corrected_item
        corrected_count += 1

    print("수정된 평가 문장:", corrected_count)
    print("전체 평가 문장:", len(company_eval_data))
    validate(company_eval_data, 500, existing_sentences | diagnostic_sentences | {x['sentence'] for x in company_aug_data})
    assert sum(bool(x['PII_set']) for x in company_eval_data)==250
    save(args.output, company_eval_data)
    save(args.categories, eval_categories)

if __name__ == "__main__": main()
