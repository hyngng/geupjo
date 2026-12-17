import { describe, expect, it } from 'vitest';
import { refineNerSpans } from '../../src/engine/nerPostprocess';
import type { NerEntityType, NerSpan } from '../../src/engine/ner';

function span(text: string, value: string, type: NerEntityType, from = 0, score = 0.99): NerSpan {
  const start = text.indexOf(value, from);
  if (start < 0) throw new Error(`missing test value: ${value}`);
  return { type, start, end: start + value.length, score };
}

function surface(text: string, spans: readonly NerSpan[]): [string, NerEntityType][] {
  return spans.map((item) => [text.slice(item.start, item.end), item.type]);
}

describe('refineNerSpans', () => {
  it('직장명은 화면에 내보내지 않는다', () => {
    const text = '한빛상사에 다니는 이영희입니다.';
    const spans = [span(text, '한빛상사', 'company'), span(text, '이영희', 'name')];
    expect(surface(text, refineNerSpans(text, spans))).toEqual([['이영희', 'name']]);
    expect(surface(text, refineNerSpans(text, spans, new Set()))).toEqual([
      ['한빛상사', 'company'], ['이영희', 'name'],
    ]);
  });

  it('생년월일 끝에 붙은 조사를 자르고 숫자가 없으면 건드리지 않는다', () => {
    const cases: [string, string, string][] = [
      ['5월 12일이 제 생일이에요.', '5월 12일이', '5월 12일'],
      ['저는 98년 3월 7일이에요.', '98년 3월 7일이', '98년 3월 7일'],
      ['생일이 1995.07.11이야.', '1995.07.11이야', '1995.07.11'],
      ['98년생', '98년생', '98년생'],
      ['일이', '일이', '일이'],
    ];
    for (const [text, raw, expected] of cases) {
      expect(surface(text, refineNerSpans(text, [span(text, raw, 'birthdate')])))
        .toEqual([[expected, 'birthdate']]);
    }
  });

  it('단어 중간에서 시작하거나 숫자 중간에서 끝나는 구간을 버린다', () => {
    const text = '부르조아가 977대대에서 왔다';
    const spans = [span(text, '조', 'name'), span(text, '97', 'birthdate')];
    expect(refineNerSpans(text, spans)).toEqual([]);
  });

  it('숫자 주소 뒤의 성씨형 주소는 이름으로 바꾼다', () => {
    const text = '착불로 보내주세요 솔내길 7 박도윤';
    const spans = [span(text, '솔내길 7', 'address'), span(text, '박도윤', 'address')];
    expect(surface(text, refineNerSpans(text, spans))).toEqual([
      ['솔내길 7', 'address'], ['박도윤', 'name'],
    ]);

    const building = '주소는 판교로 22 누리타워 6층입니다';
    expect(surface(building, refineNerSpans(building, [
      span(building, '판교로 22', 'address'), span(building, '누리타워', 'address'),
    ]))).toEqual([['판교로 22', 'address'], ['누리타워', 'address']]);

    const digitAfter = '주소는 판교로 22 안솔 6층입니다';
    expect(surface(digitAfter, refineNerSpans(digitAfter, [
      span(digitAfter, '판교로 22', 'address'), span(digitAfter, '안솔', 'address'),
    ]))).toEqual([['판교로 22', 'address'], ['안솔', 'address']]);
  });

  it('학교 꼴의 숫자 없는 주소는 학교명으로, 나머지는 버린다', () => {
    const text = '최종학력: 한별대 / 주소: 가람로 5';
    const spans = [span(text, '한별대', 'address'), span(text, '가람로 5', 'address')];
    expect(surface(text, refineNerSpans(text, spans))).toEqual([
      ['한별대', 'school'], ['가람로 5', 'address'],
    ]);

    const plain = '경기 쪽 주소 가람로 5';
    expect(surface(plain, refineNerSpans(plain, [
      span(plain, '경기', 'address'), span(plain, '가람로 5', 'address'),
    ]))).toEqual([['가람로 5', 'address']]);

    const midWord = '세대주: 독고윤아 / 주소 가람로 5';
    expect(surface(midWord, refineNerSpans(midWord, [
      span(midWord, '독고', 'address'), span(midWord, '가람로 5', 'address'),
    ]))).toEqual([['가람로 5', 'address']]);
  });

  it('장소로 쓰인 학교명과 일반명사 학교는 버리고 소속은 남긴다', () => {
    const cases: [string, string][] = [
      ['한별대학교 정문 앞에서 봬요', '한별대'],
      ['한별초 버스정류장에서 내려', '한별초'],
      ['지방 국립 대학교 나왔어요', '국립 대학교'],
      ['한별대역 3번 출구', '한별대'],
    ];
    for (const [text, value] of cases) {
      expect(surface(text, refineNerSpans(text, [span(text, value, 'school')]))).toEqual([]);
    }

    for (const [text, value] of [
      ['한별대 역사학과 다녀요', '한별대'],
      ['한별대 다녀요', '한별대'],
      ['한별고 앞으로 보내 주세요', '한별고'],
    ] as const) {
      expect(surface(text, refineNerSpans(text, [span(text, value, 'school')]))).toEqual([[value, 'school']]);
    }
  });

  it('성 한 글자만 잡은 이름과 짧게 끊긴 학교명을 넓힌다', () => {
    const name = '수령인 우채영 앞으로';
    expect(surface(name, refineNerSpans(name, [span(name, '우', 'name')]))).toEqual([['우채영', 'name']]);

    const twoCharSurname = '독고민준 님께';
    expect(surface(twoCharSurname, refineNerSpans(twoCharSurname, [span(twoCharSurname, '독', 'name')])))
      .toEqual([['독고민준', 'name']]);

    const title = '김팀장님께 전달';
    expect(surface(title, refineNerSpans(title, [span(title, '김', 'name')]))).toEqual([['김', 'name']]);

    const school = '출신교: 서강대학교 / 주소: 가람로 5';
    expect(surface(school, refineNerSpans(school, [
      span(school, '서강대', 'address'), span(school, '가람로 5', 'address'),
    ]))).toEqual([['서강대학교', 'school'], ['가람로 5', 'address']]);

    const high = '한별고등학교 2학년';
    expect(surface(high, refineNerSpans(high, [span(high, '한별고', 'school')])))
      .toEqual([['한별고등학교', 'school']]);
  });

  it('숫자 있는 주소와 다른 종류는 문맥 규칙에서 건드리지 않는다', () => {
    const text = '김하늘 생일 1999.1.2';
    const spans = [span(text, '김하늘', 'name'), span(text, '1999.1.2', 'birthdate')];
    expect(refineNerSpans(text, spans)).toEqual(spans);
  });

  it('model-handoff 5절 예문에서 파이썬 참고 구현과 같은 결과를 낸다', () => {
    const raw = (type: NerEntityType, start: number, end: number): NerSpan => ({ type, start, end, score: 0.99 });
    const cases: { text: string; input: NerSpan[]; want: [string, NerEntityType][] }[] = [
      { text: '5월 12일이 제 생일이에요.', input: [raw('birthdate', 0, 7)], want: [['5월 12일', 'birthdate']] },
      { text: '저는 98년 3월 7일이에요.', input: [raw('birthdate', 3, 13)], want: [['98년 3월 7일', 'birthdate']] },
      { text: '생일이 1995.07.11이야.', input: [raw('birthdate', 4, 14)], want: [['1995.07.11', 'birthdate']] },
      { text: '2024년 3월 5일에 회의가 있어요.', input: [], want: [] },
      { text: '김민수 과장님께 전달해 주세요.', input: [raw('name', 0, 3)], want: [['김민수', 'name']] },
      { text: '민수야, 밥 먹었어?', input: [raw('name', 0, 2)], want: [['민수', 'name']] },
      {
        text: '한빛상사에 다니는 이영희입니다.',
        input: [raw('company', 0, 4), raw('name', 10, 13)],
        want: [['이영희', 'name']],
      },
      {
        text: '배송지는 서울시 강남구 테헤란로 123 5층 502호입니다.',
        input: [raw('address', 13, 21), raw('address', 22, 29)],
        want: [['테헤란로 123', 'address'], ['5층 502호', 'address']],
      },
      {
        text: '한결빌라 B동 405호로 보내 주세요.',
        input: [raw('address', 0, 12)],
        want: [['한결빌라 B동 405호', 'address']],
      },
      { text: '3번 출구에서 만나요.', input: [], want: [] },
      { text: '저 고려대 경영학과 다녀요.', input: [raw('school', 2, 5)], want: [['고려대', 'school']] },
      { text: '우리 애가 서경초등학교 2학년이에요.', input: [raw('school', 6, 12)], want: [['서경초등학교', 'school']] },
      { text: '동신초등학교 앞에서 만나.', input: [], want: [] },
      { text: '977대대에서 근무했어요.', input: [], want: [] },
      {
        text: '최종학력: 단국대 / 자택주소: 죽전로 152 꽃메마을 402동 801호',
        input: [raw('address', 6, 9), raw('address', 18, 25), raw('address', 26, 40)],
        want: [['단국대', 'school'], ['죽전로 152', 'address'], ['꽃메마을 402동 801호', 'address']],
      },
      {
        text: '착불로 보내주세요 미리내길 5 한도현',
        input: [raw('address', 10, 16), raw('address', 17, 20)],
        want: [['미리내길 5', 'address'], ['한도현', 'name']],
      },
      { text: '수령인 우채영 앞으로 보내 주세요', input: [raw('name', 4, 7)], want: [['우채영', 'name']] },
      {
        text: '주소는 판교역로 220 안랩타워 6층입니다',
        input: [raw('address', 4, 12), raw('address', 13, 17), raw('address', 19, 20)],
        want: [['판교역로 220', 'address'], ['안랩타워', 'address']],
      },
    ];

    for (const { text, input, want } of cases) {
      expect(surface(text, refineNerSpans(text, input)), text).toEqual(want);
    }
  });
});
