"""Generate synthetic Korean address augmentation in KDPII JSON format."""
import argparse
from pathlib import Path

import random
import json
from collections import Counter


def make_address_sample(idx, template, address, positive=True):

    prefix, suffix = template.split("{address}")
    sentence = prefix + address + suffix

    pii_set = []
    labels = ["O"] * len(sentence)

    if positive:
        start = len(prefix)
        end = start + len(address)

        pii_set.append({
            "id": 0,
            "form": address,
            "label": "LC_ADDRESS",
            "begin": start,
            "end": end
        })

        labels[start] = "B-LC_ADDRESS"

        for i in range(start + 1, end):
            labels[i] = "I-LC_ADDRESS"

    return {
        "sent_idx": f"AUG_ADDRESS_{idx:05d}",
        "sentence": sentence,
        "PII_set": pii_set,
        "sent_seq": list(sentence),
        "labelling_seq": labels
    }


regions = [
    ("서울시 강남구", "테헤란로", "역삼동"),
    ("서울시 마포구", "월드컵로", "성산동"),
    ("서울시 송파구", "올림픽로", "잠실동"),
    ("서울시 관악구", "관악로", "봉천동"),
    ("서울시 서초구", "서초대로", "서초동"),
    ("경기도 성남시 수정구", "성남대로", "복정동"),
    ("경기도 성남시 분당구", "분당로", "서현동"),
    ("경기도 수원시 팔달구", "효원로", "인계동"),
    ("부산시 해운대구", "해운대로", "우동"),
    ("대전시 서구", "둔산로", "둔산동"),
    ("대구시 수성구", "달구벌대로", "범어동"),
    ("광주시 북구", "설죽로", "용봉동"),
    ("제주시", "연북로", "연동"),
    ("서울시 강동구", "천호대로", "천호동"),
    ("서울시 광진구", "능동로", "화양동")
]

apartments = [
    "푸른하늘아파트", "행복마을아파트",
    "별빛마을아파트", "햇살아파트",
    "나무숲아파트", "라온파크아파트",
    "새봄아파트", "하늘정원아파트",
    "온누리빌리지", "달빛타운",
    "그린하우스", "해솔빌라"
]

def make_road_address():
    region, road, dong = random.choice(regions)
    return f"{region} {road} {random.randint(1, 500)}"

def make_lot_address():
    region, road, dong = random.choice(regions)
    number = random.randint(1, 900)

    if random.random() < 0.5:
        number = f"{number}-{random.randint(1, 30)}"

    return f"{region} {dong} {number}"

def make_road_only():
    region, road, dong = random.choice(regions)
    return f"{region} {road}"

def make_apartment_address():
    apartment = random.choice(apartments)
    building = random.randint(101, 120)
    room = random.randint(1, 25) * 100 + random.randint(1, 6)

    return f"{apartment} {building}동 {room}호"

def make_complex_address():
    return f"{make_road_address()} {make_apartment_address()}"

def make_building_address():
    floor = random.randint(1, 20)
    room = floor * 100 + random.randint(1, 10)

    return f"{make_road_address()} {floor}층 {room}호"


positive_templates = [
    "제 주소는 {address}입니다.",
    "저는 {address}에 살아요.",
    "배송지는 {address}로 해주세요.",
    "{address}로 보내주시면 됩니다.",
    "우리 집은 {address}야.",
    "나 {address}에 살아.",
    "이사 갈 곳은 {address}입니다.",
    "수거 주소는 {address}예요.",
    "{address}인데 확인 부탁드립니다.",
    "주소: {address}",
    "{address}",
    "울 엄마 집은 {address}야.",
    "친구가 {address}에 살고 있어.",
    "저번에 {address}로 이사했어.",
    "택배는 {address}로 부탁드려요.",
    "현재 거주지는 {address}입니다.",
    "{address} 맞으시죠?",
    "나 지금 {address}에서 자취해.",
    "받으실 주소는 {address}입니다.",
    "제 집 주소가 {address}거든요.",
    "{address}임",
    "{address}로 보내줘.",
    "저 {address} 사는데요.",
    "주소 입력할게요. {address}",
    "거주지 변경했습니다. {address}"
]

negative_templates = [
    "{address}에 놀러 갔어.",
    "{address}는 오늘 날씨가 어때?",
    "{address}에 맛집이 많더라.",
    "{address}에서 축제가 열린대.",
    "{address}에 가본 적 있어?",
    "{address}에 사람이 많더라.",
    "{address}에 비가 많이 온대.",
    "{address} 관광지를 추천해 줘.",
    "{address}에서 행사가 열린대.",
    "{address} 관련 뉴스를 봤어.",
    "{address}에 새로운 공원이 생겼대.",
    "{address}까지 얼마나 걸려?"
]

negative_places = [
    "서울", "부산", "경기도", "제주도",
    "대한민국", "일본", "미국",
    "강남구", "마포구", "송파구",
    "분당구", "복정동", "역삼동",
    "면목4동", "화서2동", "봉천동",
    "수원시", "성남시", "인천시",
    "광주광역시", "대전광역시",
    "충청북도", "경상남도"
]


import random
import json
import os


admin_dongs = [
    "면목4동", "상계6동", "신정3동",
    "잠실2동", "목5동", "화곡1동",
    "역삼1동", "역삼2동", "삼성1동",
    "삼성2동", "대치1동", "대치2동",
    "방배1동", "방배2동", "방배3동",
    "서초1동", "서초2동", "서초3동",
    "논현1동", "논현2동"
]

road_names = [
    "테헤란로", "성남대로", "월드컵로",
    "강남대로", "송파대로", "올림픽로",
    "관악로", "종로", "세종대로",
    "양재대로", "동호로", "연희로",
    "신촌로", "마포대로", "봉은사로"
]

building_names = [
    "행복아파트", "별빛아파트", "해솔빌라",
    "푸른마을아파트", "햇살빌라",
    "한빛아파트", "하늘아파트",
    "새봄빌라", "그린타워", "센트럴빌딩",
    "미래빌딩", "드림타워",
    "한울아파트", "은하빌라", "솔빛아파트"
]


admin_templates = [
    "{value}에서 축제가 열려요.",
    "{value}에 맛집이 많아요.",
    "{value} 주민센터에 다녀왔어요.",
    "{value}은 교통이 편리해요.",
    "{value}에 비가 많이 왔어요.",
    "{value}에서 행사를 개최합니다.",
    "{value} 주변에 공원이 많아요.",
    "{value}의 인구가 증가했어요.",
    "{value}에 새로운 카페가 생겼어요.",
    "{value}에서 환경 정화 활동을 진행합니다.",
    "{value}의 날씨를 알려주세요.",
    "{value}에서 지역 축제를 준비하고 있어요.",
    "{value} 주변 교통 상황이 궁금해요.",
    "{value}에 도서관이 있나요?",
    "{value}의 상권이 활성화되고 있어요."
]

road_templates = [
    "{value}에 교통 체증이 심해요.",
    "{value} 주변에 맛집이 많아요.",
    "{value}에서 교통사고가 발생했어요.",
    "{value}의 도로 공사가 시작됐어요.",
    "{value} 근처에 카페가 많아요.",
    "{value} 교통 상황을 알려주세요.",
    "{value}에 버스전용차로가 있어요.",
    "{value} 주변 상권이 발달했어요.",
    "{value}에서 마라톤 대회가 열려요.",
    "{value}의 일부 구간이 통제됩니다.",
    "{value}에 가로수가 많아요.",
    "{value} 주변에 지하철역이 있나요?",
    "{value}에서 차량 정체가 발생했어요.",
    "{value}의 도로 상태를 점검합니다.",
    "{value} 근처에서 행사가 열려요."
]

building_templates = [
    "{value} 앞에 편의점이 있어요.",
    "{value} 주변에 공원이 많아요.",
    "{value} 근처에서 행사가 열려요.",
    "{value}의 외벽을 보수하고 있어요.",
    "{value} 앞 도로가 혼잡해요.",
    "{value} 주변 상권이 발달했어요.",
    "{value} 근처에 버스정류장이 있어요.",
    "{value}의 시설을 점검하고 있어요.",
    "{value} 앞에 새로운 카페가 생겼어요.",
    "{value} 주변 환경을 조사했어요.",
    "{value} 근처에 식당이 많아요.",
    "{value}의 주차 시설을 개선합니다.",
    "{value} 주변 도로를 정비합니다.",
    "{value} 앞에서 공사가 진행 중이에요.",
    "{value}의 안전 점검이 예정되어 있어요."
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--train', type=Path, required=True)
    parser.add_argument('--valid', type=Path, required=True)
    parser.add_argument('--test', type=Path, required=True)
    parser.add_argument('--exclude', type=Path, action='append', default=[], help='Optional existing augmentation or evaluation JSON arrays (sentence field).')
    parser.add_argument('--output', type=Path, default=Path('model/data/address_aug_v2.json'))
    args = parser.parse_args()
    excluded = set()
    for path in [args.train, args.valid, args.test, *args.exclude]:
        with path.open(encoding='utf-8') as f:
            excluded.update(row['sentence'] for row in json.load(f))
    random.seed(42)
    generation_plan = [
        ("도로명 주소", 500, make_road_address),
        ("지번 주소", 300, make_lot_address),
        ("도로명 단독", 200, make_road_only),
        ("아파트 동호수", 400, make_apartment_address),
        ("복합 상세주소", 400, make_complex_address),
        ("건물 층호수", 200, make_building_address)
    ]

    # 기존 학습 문장과의 중복 방지
    seen = set(excluded)

    aug_address_data = []
    generation_counts = Counter()

    for category, target, generator in generation_plan:

        attempts = 0

        while generation_counts[category] < target:

            attempts += 1

            if attempts > target * 100:
                raise RuntimeError(f"{category} 생성 수량 부족")

            address = generator()
            template = random.choice(positive_templates)

            sample = make_address_sample(
                len(aug_address_data),
                template,
                address,
                positive=True
            )

            if sample["sentence"] in seen:
                continue

            seen.add(sample["sentence"])
            aug_address_data.append(sample)
            generation_counts[category] += 1

    # 반례 후보 생성
    negative_candidates = []

    for place in negative_places:
        for template in negative_templates:
            negative_candidates.append((template, place))

        # 거주 문맥이 있어도 단순 지역명은 L2 제외
        for template in positive_templates:
            negative_candidates.append((template, place))

    random.shuffle(negative_candidates)

    for template, place in negative_candidates:

        if generation_counts["반례"] >= 500:
            break

        sample = make_address_sample(
            len(aug_address_data),
            template,
            place,
            positive=False
        )

        if sample["sentence"] in seen:
            continue

        seen.add(sample["sentence"])
        aug_address_data.append(sample)
        generation_counts["반례"] += 1

    assert generation_counts["반례"] == 500

    print("===== 증강 데이터 생성 결과 =====")

    for category, count in generation_counts.items():
        print(f"{category}: {count}개")

    print("전체:", len(aug_address_data))
    random.seed(42)

    hard_negative_data = []
    hard_negative_counts = Counter()

    # 기존 데이터와 중복 방지
    seen_sentences = set(seen)

    negative_groups = [
        ("숫자 포함 행정동", admin_dongs, admin_templates, 200),
        ("일반 도로명", road_names, road_templates, 150),
        ("일반 건물명", building_names, building_templates, 150)
    ]

    for category, values, templates, target in negative_groups:

        candidates = [
            template.format(value=value)
            for value in values
            for template in templates
        ]

        candidates = list(dict.fromkeys(candidates))
        random.shuffle(candidates)

        count = 0

        for sentence in candidates:

            if sentence in seen_sentences:
                continue

            sample = {
                "sent_idx": (
                    f"AUG_ADDR_NEG_{len(hard_negative_data):05d}"
                ),
                "sentence": sentence,
                "PII_set": [],
                "sent_seq": list(sentence),
                "labelling_seq": ["O"] * len(sentence)
            }

            hard_negative_data.append(sample)
            seen_sentences.add(sentence)

            hard_negative_counts[category] += 1
            count += 1

            if count == target:
                break

        assert count == target, f"{category} 데이터 부족"

    print("===== 추가 주소 반례 생성 결과 =====")

    for category, count in hard_negative_counts.items():
        print(f"{category}: {count}개")

    print("전체 데이터:", len(hard_negative_data))
    rows = aug_address_data + hard_negative_data
    assert len(rows) == 3000
    assert sum(bool(r['PII_set']) for r in rows) == 2000
    assert len({r['sentence'] for r in rows}) == 3000
    assert len({r['sent_idx'] for r in rows}) == 3000
    assert not ({r['sentence'] for r in rows} & excluded)
    for row in rows:
        sentence = row['sentence']
        assert row['sent_seq'] == list(sentence)
        expected = ['O'] * len(sentence)
        for pii in row['PII_set']:
            start, end = pii['begin'], pii['end']
            assert 0 <= start < end <= len(sentence)
            assert sentence[start:end] == pii['form']
            assert pii['label'] == 'LC_ADDRESS'
            expected[start:end] = ['B-LC_ADDRESS'] + ['I-LC_ADDRESS'] * (end-start-1)
        assert row['labelling_seq'] == expected
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open('x', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=2)
    print(f'검증 통과: 3000개 (양성 2000, 반례 1000) / {args.output}')

if __name__ == '__main__':
    main()
