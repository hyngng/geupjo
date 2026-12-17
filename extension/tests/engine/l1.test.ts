import { describe, expect, it } from 'vitest';
import { detectSync, filterAndMerge, judge } from '../../src/engine';
import { buildAutomaticPlan } from '../../src/engine/automatic';
import { luhn } from '../../src/engine/l1/card';
import { applyChoices } from '../../src/engine/transform';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';

const opts = { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set<string>() };
const types = (text: string) => detectSync(text, opts).map((d) => d.type);

// 설계 문서 12장 평가셋 형식: 잡아야 하는 문장 / 잡으면 안 되는 문장을 항목마다 20개씩 채울 것
describe('전화번호', () => {
  it.each([
    '제 번호는 010-1234-5678이에요',
    '연락처 01012345678',
    '010 1234 5678로 문자 주세요',
    '사무실 02-123-4567',
  ])('탐지: %s', (s) => expect(types(s)).toContain('phone'));

  it.each([
    '주문번호 0101234567890',          // 앞뒤가 숫자에 붙음
    '1588-1234로 문의',                // 대표번호
    '12월 1일까지 과제 제출',
  ])('탐지 안 함: %s', (s) => expect(types(s)).not.toContain('phone'));
});

describe('주민등록번호', () => {
  it('유효한 날짜면 탐지', () => expect(types('주민번호 030512-3123456')).toContain('rrn'));
  it('날짜가 아니면 제외', () => expect(types('번호 031332-3123456')).not.toContain('rrn'));
});

describe('카드번호', () => {
  it('Luhn 검증', () => {
    expect(luhn('4111 1111 1111 1111')).toBe(true);
    expect(luhn('4111 1111 1111 1112')).toBe(false);
  });
  it('Luhn 통과하면 탐지', () => expect(types('카드 4111-1111-1111-1111')).toContain('card'));
  it('Luhn 실패하면 제외', () => expect(types('카드 4111-1111-1111-1112')).not.toContain('card'));
  it('명시적인 카드번호 필드의 형식상 테스트 값은 checksum 실패와 무관하게 찾는다', () => {
    const found = detectSync('카드번호: 1234-5678-9012-3456', opts).find((d) => d.type === 'card');
    expect(found?.text).toBe('1234-5678-9012-3456');
    expect(found?.reason).toContain('필드 라벨');
  });
});

describe('이메일', () => {
  it('탐지', () => expect(types('메일은 hong@gmail.com')).toContain('email'));

  it('이메일 필드에 적힌 example.com 주소는 예시 주소 감점 없이 보호 대상으로 처리한다', () => {
    const text = '- 이메일: minjun.kim94@example.com';
    const email = detectSync(text, opts).find((d) => d.type === 'email');
    expect(email?.text).toBe('minjun.kim94@example.com');
    expect(judge(email!, 'normal')).toBe('protect');
    expect(buildAutomaticPlan(text, [email!], { alertLevel: 'normal', defaultAction: 'mask' }).text)
      .toBe('- 이메일: m***@example.com');
  });

  it('문장 중간에 이메일 문맥과 함께 적힌 example.com 주소도 보호 대상으로 처리하고 문맥 없는 단독 예시는 감점한다', () => {
    const withContext = detectSync('연락처 이메일은 hong@example.com 입니다', opts).find((d) => d.type === 'email');
    expect(judge(withContext!, 'normal')).toBe('protect');
    const bare = detectSync('여기에 hong@example.com 이 있습니다', opts).find((d) => d.type === 'email');
    expect(judge(bare!, 'normal')).toBe('ignore');
  });

  it('명시적 카드번호와 인접한 급여 문맥이 서로의 점수에 영향을 주지 않고 함께 처리된다', () => {
    const text = '- 카드번호: 1234-5678-9012-3456\n- 카드 유효기간: 09/29\n- 연봉: 5,800만 원';
    const card = detectSync(text, opts).find((d) => d.type === 'card');
    expect(card?.text).toBe('1234-5678-9012-3456');
    expect(judge(card!, 'normal')).toBe('protect');
    expect(buildAutomaticPlan(text, [card!], { alertLevel: 'normal', defaultAction: 'mask' }).text)
      .toBe('- 카드번호: ****-****-****-3456\n- 카드 유효기간: 09/29\n- 연봉: 5,800만 원');
  });
});

describe('정규화와 규칙 기반 L2', () => {
  it('전각 숫자와 구분자로 쓴 전화번호도 원문 구간을 유지해 찾는다', () => {
    const found = detectSync('연락처 ０１０－１２３４－５６７８', opts);
    expect(found.find((d) => d.type === 'phone')?.text).toBe('０１０－１２３４－５６７８');
  });

  it('이름 표현 문맥에서 이름을 찾는다', () => {
    expect(detectSync('제 이름은 가나다입니다.', opts).find((d) => d.type === 'name')?.text).toBe('가나다');
  });

  it('긴 구조화 입력의 이름·가족 이름·회사·학교 필드 값을 라벨 범위로 찾는다', () => {
    const text = '- 이름: 가나다\n- 배우자: 라마바 (생일은 2000년 1월 2일)\n- 회사명: 가상연구소 주식회사\n- 학교: 가상대학교';
    const found = detectSync(text, opts);
    expect(found.filter((d) => d.type === 'name').map((d) => d.text)).toEqual(['가나다', '라마바']);
    expect(found.find((d) => d.type === 'company')?.text).toBe('가상연구소 주식회사');
    expect(found.find((d) => d.type === 'school')?.text).toBe('가상대학교');
    for (const detection of found) expect(text.slice(detection.start, detection.end)).toBe(detection.text);
  });

  it('개인정보 필드의 빈 상태와 라벨 없는 일반 문장은 이름·회사·학교로 보지 않는다', () => {
    const text = '이름: 없음\n회사명: 미상\n학교: 비공개\n오늘 학교 근처 회사에서 회의를 했습니다.';
    const found = detectSync(text, opts);
    expect(found.filter((d) => ['name', 'company', 'school'].includes(d.type))).toEqual([]);
  });

  it('학교 종류 접미사가 붙은 학교명은 문맥 없이도 학교로 찾는다', () => {
    for (const text of [
      '저는 예시고등학교에 다닙니다.',
      '제 학교는 예시고등학교입니다.',
      '다니는 학교는 예시고등학교입니다.',
      '예시중학교 졸업했습니다.',
      '예시초등학교에 다녀요.',
      '예시대학교 학생입니다.',
    ]) {
      const found = detectSync(text, opts).filter((d) => d.type === 'school');
      expect(found.map((d) => d.text), text).toEqual([
        text.includes('중학교') ? '예시중학교'
          : text.includes('초등학교') ? '예시초등학교'
            : text.includes('대학교') ? '예시대학교'
              : '예시고등학교',
      ]);
    }
  });

  it('모델이 학교명을 회사명으로 분류해도 규칙 학교명이 우선한다', () => {
    const text = '제 학교는 예시고등학교입니다.';
    const rules = detectSync(text, opts);
    const ner = [{
      type: 'company' as const, level: 'L2' as const, start: 6, end: 13, text: '예시고등학교',
      score: 0.71, reason: '로컬 NER 모델', source: 'ner' as const,
    }];
    const merged = filterAndMerge([...rules, ...ner], opts);
    expect(merged.map((d) => [d.type, d.text])).toEqual([['school', '예시고등학교']]);
  });

  it('일반 명사로 쓰인 학교 종류 단어는 학교명으로 보지 않는다', () => {
    for (const text of ['대학교 때 친구야.', '초등학교에 다녀요.', '고등학교 졸업했어요.', '국립대학교에 다닙니다.']) {
      expect(detectSync(text, opts).filter((d) => d.type === 'school'), text).toEqual([]);
    }
  });

  it('주소 문맥의 도로명 주소를 찾는다', () => {
    expect(detectSync('주소는 서울시 가상구 시험로 12', opts).find((d) => d.type === 'address')?.text)
      .toBe('서울시 가상구 시험로 12');
  });

  it('생년월일 문맥에서 유효한 날짜를 찾는다', () => {
    expect(detectSync('생일은 2000년 1월 2일입니다.', opts).find((d) => d.type === 'birthdate')?.text)
      .toBe('2000년 1월 2일');
  });

  it('가족 관계 뒤의 년생 날짜도 생년월일로 찾는다', () => {
    expect(detectSync('배우자: 라마바 (2000년 1월 2일생)', opts).find((d) => d.type === 'birthdate')?.text)
      .toBe('2000년 1월 2일');
  });

  it('송장 문맥에서 번호를 찾는다', () => {
    expect(detectSync('택배 송장번호 123456789012', opts).find((d) => d.type === 'invoice')?.text)
      .toBe('123456789012');
  });
});

describe('판정과 치환', () => {
  it('문맥이 있으면 팝업 대상', () => {
    const [d] = detectSync('연락처 010-1234-5678', opts);
    expect(d).toBeDefined();
    expect(judge(d!, 'normal')).toBe('protect');
  });

  it('마스킹은 뒤쪽부터 적용되어 위치가 어긋나지 않음', () => {
    const text = '010-1234-5678, hong@gmail.com';
    const found = detectSync(text, opts);
    const out = applyChoices(text, found.map((d) => ({ detection: d, choice: 'mask' as const })));
    expect(out).toBe('010-****-****, h***@gmail.com');
  });

  it('예외 목록은 제외', () => {
    const d = detectSync('hong@gmail.com', { ...opts, exceptions: ['hong@gmail.com'] });
    expect(d).toHaveLength(0);
  });

  it('이름은 마스킹 시 첫 글자만 남기고 일반화 시 누군가로 바꾼다', () => {
    const detection = { type: 'name' as const, level: 'L2' as const, start: 0, end: 3, text: '가나다', score: 0.9, reason: '테스트' };
    expect(applyChoices('가나다', [{ detection, choice: 'mask' }])).toBe('가**');
    expect(applyChoices('가나다', [{ detection, choice: 'generalize' }])).toBe('누군가');
  });
});
