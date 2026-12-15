import argparse
from company_common import *

def main():
    parser = argparse.ArgumentParser()
    for name in ('train','valid','test','pool','output'):
        parser.add_argument('--'+name, required=True)
    args = parser.parse_args()
    train_data, valid_data, test_data = [load(getattr(args,k)) for k in ('train','valid','test')]
    pool = load(args.pool)
    train_company_names = pool['train_companies']
    eval_company_names = pool['eval_companies']
    ambiguous_companies = pool['company_groups']['문맥 혼동 기업명']

    positive_templates = [
        "저는 {company}에서 근무하고 있습니다.",
        "저는 {company}에 재직 중입니다.",
        "현재 {company}에서 일하고 있어요.",
        "나 {company} 다녀.",
        "나 지금 {company}에서 일해.",
        "우리 언니는 {company} 다녀.",
        "우리 오빠는 {company}에서 근무해.",
        "아빠가 {company}에서 일하세요.",
        "엄마 직장은 {company}야.",
        "친구가 {company} 직원이야.",
        "제 남편은 {company}에 다닙니다.",
        "동생이 {company}에 입사했어.",
        "지난달부터 {company}에서 일하고 있어.",
        "예전에 {company}에서 근무했어요.",
        "작년에 {company}에서 퇴사했어.",
        "{company}에서 3년째 일하고 있어.",
        "직장명은 {company}입니다.",
        "회사명: {company}",
        "근무처: {company}",
        "소속: {company}",
        "나 {company} 신입사원이야.",
        "지금 {company} 인턴으로 일하고 있어.",
        "{company}에서 계약직으로 근무 중이야.",
        "친구는 {company}에서 개발자로 일해.",
        "나는 {company} 소속 직원입니다.",
        "울 언니 {company} 다님.",
        "나 {company} 재직중임.",
        "동생 직장이 {company}래.",
        "{company} 입사한 지 두 달 됐어.",
        "우리 가족 중에 {company} 다니는 사람이 있어."
    ]

    indirect_templates = [
        "저희 회사인 {company}에서는 재택근무가 가능해요.",
        "우리 회사 {company}는 복지가 좋은 편이야.",
        "{company} 인사팀에서 근무하고 있습니다.",
        "{company} 소속 개발팀입니다.",
        "{company} 직원으로서 말씀드립니다.",
        "안녕하세요. {company} 영업팀 소속입니다.",
        "제가 다니는 곳은 {company}예요.",
        "제 소속 회사는 {company}입니다.",
        "우리 직장인 {company}는 출퇴근 시간이 자유로워.",
        "{company}에서 급여를 받고 있어요.",
        "{company} 사원증을 잃어버렸어.",
        "내 명함에 {company}라고 적혀 있어.",
        "제가 근무하는 회사 {company}에 문의해 주세요.",
        "저희 {company}에서 근무 중인 직원입니다.",
        "우리 회사 이름은 {company}야."
    ]

    print("일반 양성 템플릿:", len(positive_templates))
    print("간접 소속 템플릿:", len(indirect_templates))
    mention_templates = [
        "{company}라는 회사 알아?",
        "{company}의 매출이 궁금해.",
        "{company} 관련 뉴스를 읽었어.",
        "{company}의 기업 전망은 어때?",
        "{company} 홈페이지를 찾아봤어.",
        "{company}에 대해 조사하고 있어.",
        "{company}의 직원 수가 궁금해.",
        "{company}의 복지 제도를 알아봤어.",
        "{company}에 관한 기사를 봤어.",
        "{company}의 사업 분야가 뭐야?",
        "{company} 광고를 본 적 있어.",
        "{company}의 기업 정보를 정리해 줘.",
        "{company}는 어떤 회사야?",
        "{company}의 경쟁사가 어디야?",
        "{company} 관련 자료를 찾아줘.",
        "{company}의 채용 공고를 읽었어.",
        "{company}에 전화해서 문의했어.",
        "{company} 본사 앞을 지나갔어.",
        "{company}의 대표 제품이 뭐야?",
        "{company}의 성장 가능성을 분석해 줘."
    ]

    application_templates = [
        "{company}에 취업하고 싶어.",
        "{company}에 지원할 예정이야.",
        "{company} 면접을 준비하고 있어.",
        "{company}에 이력서를 제출했어.",
        "{company} 입사를 목표로 공부하고 있어.",
        "{company} 채용에 지원했어.",
        "{company}에 들어가고 싶다.",
        "{company} 자기소개서를 작성 중이야.",
        "{company} 면접에서 떨어졌어.",
        "{company} 서류 전형에서 탈락했어.",
        "{company} 취업 준비 중이야.",
        "{company} 입사 시험을 준비하고 있어.",
        "{company}에 지원할까 고민 중이야.",
        "{company}에 취업하는 게 꿈이야.",
        "{company} 면접을 볼 예정입니다.",
        "{company}에 지원하려면 뭐가 필요해?",
        "{company}에서 일하고 싶어.",
        "{company} 입사 조건이 궁금해.",
        "{company}에 지원서를 작성하고 있어.",
        "{company} 채용 설명회에 참석했어."
    ]

    negation_templates = [
        "나는 {company} 직원이 아니야.",
        "저는 {company}에 다니지 않습니다.",
        "나 {company}에서 일하는 거 아니야.",
        "우리 언니는 {company}에 근무하지 않아.",
        "{company}에 입사하지 못했어.",
        "{company}에 취업한 적 없어.",
        "나는 {company} 소속이 아니야.",
        "친구는 {company} 직원이 아니래.",
        "{company}에서 일한 적 없습니다.",
        "내 직장은 {company}가 아니야.",
        "{company}에 지원했지만 입사하지 못했어.",
        "우리 가족 중에는 {company}에 다니는 사람이 없어.",
        "제가 {company} 직원이라는 건 사실이 아닙니다.",
        "나 {company} 안 다녀.",
        "동생은 {company}에 입사한 적 없어."
    ]

    print("단순 언급 템플릿:", len(mention_templates))
    print("취업 관련 템플릿:", len(application_templates))
    print("부정 표현 템플릿:", len(negation_templates))
    service_templates = {
        "당근": [
            "오늘 당근을 먹었어.",
            "당근에서 중고 물건을 샀어.",
            "당근으로 자전거를 팔았어.",
            "당근에 중고 거래 글을 올렸어.",
            "마트에서 당근을 사 왔어."
        ],
        "토스": [
            "토스로 돈을 보냈어.",
            "토스에서 계좌를 확인했어.",
            "토스 앱을 설치했어.",
            "토스로 송금해 줘.",
            "토스에서 소비 내역을 확인했어."
        ],
        "네이버": [
            "네이버에서 검색했어.",
            "네이버로 맛집을 찾아봤어.",
            "네이버에 로그인했어.",
            "네이버에서 뉴스를 읽었어."
        ],
        "쿠팡": [
            "쿠팡에서 물건을 주문했어.",
            "쿠팡으로 생필품을 샀어.",
            "쿠팡 배송이 도착했어.",
            "쿠팡에서 가격을 비교했어."
        ],
        "배민": [
            "배민으로 치킨을 주문했어.",
            "배민에서 쿠폰을 받았어.",
            "배민 앱을 실행했어."
        ],
        "배달의민족": [
            "배달의민족에서 음식을 주문했어.",
            "배달의민족 앱을 설치했어."
        ],
        "카카오": [
            "카카오 계정으로 로그인했어.",
            "카카오 서비스를 이용하고 있어.",
            "카카오 계정 비밀번호를 변경했어."
        ],
        "삼성전자": [
            "삼성전자 제품을 구매했어.",
            "삼성전자 냉장고를 사용하고 있어.",
            "삼성전자에서 출시한 제품을 찾아봤어."
        ],
        "현대자동차": [
            "현대자동차에서 만든 차를 샀어.",
            "현대자동차 신차를 알아보고 있어.",
            "현대자동차 차량을 운전하고 있어."
        ],
        "국민은행": [
            "국민은행에서 적금을 가입했어.",
            "국민은행 계좌를 개설했어.",
            "국민은행에서 대출 상담을 받았어."
        ],
        "멜론": [
            "멜론으로 음악을 듣고 있어.",
            "멜론 이용권을 구매했어.",
            "디저트로 멜론을 먹었어."
        ],
        "크림": [
            "크림에서 운동화를 구매했어.",
            "빵에 크림을 발라 먹었어."
        ],
        "라인": [
            "라인으로 메시지를 보냈어.",
            "눈에 아이라인을 그렸어."
        ],
        "오늘의집": [
            "오늘의집에서 가구를 샀어.",
            "오늘의집에서 인테리어 사진을 봤어."
        ],
        "무신사": [
            "무신사에서 옷을 주문했어.",
            "무신사에서 할인 쿠폰을 받았어."
        ],
        "올리브영": [
            "올리브영에서 화장품을 샀어.",
            "올리브영 세일 기간이 언제야?"
        ],
        "직방": [
            "직방에서 원룸을 찾아봤어.",
            "직방 앱으로 매물을 확인했어."
        ],
        "쏘카": [
            "쏘카로 차를 빌렸어.",
            "쏘카 이용 요금을 확인했어."
        ]
    }

    print("서비스 반례 기업명:", len(service_templates))
    print("서비스 반례 기본 문장:",
          sum(len(v) for v in service_templates.values()))
    mixed_templates = [
        "{negative}에 지원했지만 지금은 {positive}에서 일해.",
        "{negative} 관련 뉴스를 읽었고 나는 {positive}에 다녀.",
        "{negative}의 복지가 궁금하지만 내 직장은 {positive}야.",
        "{negative} 직원은 아니고 {positive} 직원이야.",
        "{negative} 면접에서 떨어졌고 {positive}에 입사했어.",
        "친구는 {positive}에서 일하고 {negative}에 관심이 있어.",
        "나는 {positive}에서 근무하고 {negative} 채용 공고를 읽었어.",
        "{positive}에서 일하지만 {negative}에 지원할까 고민 중이야.",
        "우리 언니는 {positive}에 다니고 {negative} 관련 자료를 조사해.",
        "현재 {positive}에 재직 중이며 {negative}의 사업 분야가 궁금합니다.",
        "{negative}에서 일하는 건 아니고 {positive}에 소속돼 있어.",
        "{positive}에 입사하기 전에 {negative} 면접을 봤어."
    ]

    same_company_templates = [
        "{negative}에 지원했었고 결국 {positive}에 입사했어.",
        "{negative}의 채용 공고를 보고 지원해서 지금은 {positive}에서 일해.",
        "나는 {positive} 직원이고 {negative} 관련 뉴스를 읽었어.",
        "{positive}에서 일하면서 {negative}의 기업 정보를 정리했어."
    ]

    print("서로 다른 기업 복합 템플릿:", len(mixed_templates))
    print("동일 기업 복합 템플릿:", len(same_company_templates))
    import random
    from collections import Counter

    random.seed(42)

    company_aug_data = []
    category_counts = Counter()

    existing_sentences = {
        item["sentence"]
        for dataset in [train_data, valid_data, test_data]
        for item in dataset
    }

    # 기존 진단용 50개 문장도 학습에서 제외
    diagnostic_sentences = {
        text
        for group in test_groups.values()
        for text, expected in group
    }

    used_sentences = existing_sentences | diagnostic_sentences

    def add_sample(sentence, spans, category):

        if sentence in used_sentences:
            return False

        sample = make_company_sample(
            len(company_aug_data),
            sentence,
            spans
        )

        company_aug_data.append(sample)
        used_sentences.add(sentence)
        category_counts[category] += 1

        return True
    def generate_single_group(
        names, templates, target, positive, category
    ):

        count = 0
        attempts = 0

        while count < target and attempts < target * 50:

            attempts += 1

            company = random.choice(names)
            template = random.choice(templates)

            sentence, spans = render_single(
                template, company, positive
            )

            if add_sample(sentence, spans, category):
                count += 1

        print(f"{category}: {count}/{target}")


    generate_single_group(
        train_company_names,
        positive_templates,
        1000, True, "일반 직장 소속"
    )

    generate_single_group(
        ambiguous_companies,
        positive_templates,
        1000, True, "문맥 혼동 기업명 소속"
    )

    generate_single_group(
        train_company_names,
        indirect_templates,
        500, True, "간접 소속"
    )

    generate_single_group(
        train_company_names,
        mention_templates,
        1000, False, "기업 단순 언급"
    )

    generate_single_group(
        train_company_names,
        application_templates,
        1000, False, "취업 희망 및 지원"
    )

    generate_single_group(
        train_company_names,
        negation_templates,
        500, False, "소속 부정"
    )
    service_prefixes = [
        "",
        "오늘 ",
        "어제 ",
        "방금 ",
        "지난주에 ",
        "아까 ",
        "친구랑 얘기하다가 ",
        "집에 가는 길에 ",
        "생각해 보니까 ",
        "얼마 전에 ",
        "참고로 ",
        "그러고 보니 "
    ]

    service_candidates = list({
        prefix + sentence
        for sentences in service_templates.values()
        for sentence in sentences
        for prefix in service_prefixes
        if not (
            prefix.strip() in ["오늘", "어제", "방금", "아까"]
            and sentence.startswith("오늘 ")
        )
    })

    service_candidates.sort()
    random.shuffle(service_candidates)

    service_count = 0

    for sentence in service_candidates:

        if service_count >= 500:
            break

        if add_sample(sentence, [], "서비스 및 제품 이용"):
            service_count += 1

    print("서비스 및 제품 이용:", service_count)
    def generate_mixed_group(target, same_company=False):

        count = 0
        attempts = 0

        while count < target and attempts < target * 50:

            attempts += 1

            if same_company:

                positive = random.choice(train_company_names)
                negative = positive

                template = random.choice(
                    same_company_templates
                )

                category = "동일 기업 복합 문맥"

            else:

                positive, negative = random.sample(
                    train_company_names, 2
                )

                template = random.choice(mixed_templates)

                category = "서로 다른 기업 복합 문맥"

            sentence, spans = render_mixed(
                template, positive, negative
            )

            if add_sample(sentence, spans, category):
                count += 1

        print(f"{category}: {count}/{target}")


    generate_mixed_group(700, False)
    generate_mixed_group(300, True)
    validate(company_aug_data, 6500, existing_sentences | diagnostic_sentences)
    assert sum(bool(x['PII_set']) for x in company_aug_data)==3500
    assert not any(name in x['sentence'] for name in eval_company_names for x in company_aug_data)
    save(args.output, company_aug_data)

if __name__ == "__main__": main()
