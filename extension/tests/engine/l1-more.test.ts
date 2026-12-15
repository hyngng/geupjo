// L1 추가 탐지기: 계좌번호, 여권번호, 차량번호, API 키
import { describe, expect, it } from 'vitest';
import { detectSync, judge } from '../../src/engine';
import { applyChoices, ReplacementMap } from '../../src/engine/transform';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';

const opts = { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set<string>() };
const detect = (text: string) => detectSync(text, opts);
const types = (text: string) => detect(text).map((d) => d.type);
const find = (text: string, type: string) => detect(text).find((d) => d.type === type);
const maskAll = (text: string) =>
  applyChoices(text, detect(text).map((d) => ({ detection: d, choice: 'mask' as const })), new ReplacementMap());

describe('계좌번호', () => {
  it.each([
    '신한 110-123-456789로 입금해 주세요',
    '계좌번호 1002-123-456789 (우리은행)',
    '카카오뱅크 3333-01-1234567 예금주 홍길동',
    '국민은행 123456-78-901234',
    '환불 계좌: 12345678901234',
  ])('탐지: %s', (s) => expect(types(s)).toContain('account'));

  it.each([
    '1234567890123',                      // 문맥 없음
    '주문번호 1234-5678-901234',          // 계좌 문맥 없음
    '입금 확인되면 010-1234-5678로 문자', // 전화번호 모양은 phone 이 맡는다
    '입금일 2026-12-06',                  // 숫자 8자리
  ])('계좌로 탐지 안 함: %s', (s) => expect(types(s)).not.toContain('account'));

  it('은행명만 있어도 팝업 대상 ("신한 110-123-456789"처럼 흔히 쓰는 형태)', () => {
    const d = find('신한 110-123-456789', 'account')!;
    expect(judge(d, 'normal')).toBe('protect');
  });

  it('은행명 + 계좌 문맥이면 팝업 대상', () => {
    const d = find('신한은행 계좌 110-123-456789', 'account')!;
    expect(judge(d, 'normal')).toBe('protect');
  });

  it('입금 문장 속 전화번호는 phone 으로 탐지', () => {
    expect(types('입금 확인되면 010-1234-5678로 문자')).toContain('phone');
  });

  it('마스킹은 끝 4자리만 남김', () => {
    expect(maskAll('계좌 110-123-456789')).toBe('계좌 ***-***-**6789');
  });
});

describe('여권번호', () => {
  it.each(['여권번호 M12345678', '여권 M123A4567 입니다', 'passport no. S87654321'])(
    '탐지: %s',
    (s) => expect(types(s)).toContain('passport'),
  );

  it('여권 문맥이 있으면 팝업 대상', () => {
    expect(judge(find('여권번호 M12345678', 'passport')!, 'normal')).toBe('protect');
  });

  it('문맥 없는 같은 모양은 확인 필요 수준', () => {
    expect(judge(find('코드 M12345678', 'passport')!, 'normal')).toBe('review');
  });

  it.each(['모델 AB12345678', 'M1234567', 'm12345678'])('탐지 안 함: %s', (s) =>
    expect(types(s)).not.toContain('passport'),
  );
});

describe('차량번호', () => {
  it.each(['123가4567', '내 차 12가3456 이에요', '차량번호 123가 4567', '서울12가3456 차주분', '주차장 34나 5678'])(
    '탐지: %s',
    (s) => expect(types(s)).toContain('vehicle'),
  );

  it.each(['123가4567', '12가3456', '제 거 123가4567 흰색이에요'])('문맥 없이 번호만 써도 팝업 대상: %s', (s) => {
    expect(judge(find(s, 'vehicle')!, 'normal')).toBe('protect');
  });

  it('앞자리 3자리(신형)를 통째로 잡음', () => {
    expect(find('123가4567', 'vehicle')?.text).toBe('123가4567');
  });

  it.each(['3학년2020학번', '12월3456', '1234가5678', '12가345'])('탐지 안 함: %s', (s) =>
    expect(types(s)).not.toContain('vehicle'),
  );

  it('마스킹은 뒤 4자리만 가림', () => {
    expect(maskAll('차량번호 123가4567')).toBe('차량번호 123가****');
  });
});

describe('API 키', () => {
  const OPENAI = 'sk-proj-' + 'Ab3dEf6hIj9kLm2nOp5qRs8t';
  const ANTHROPIC = 'sk-ant-api03-' + 'Ab3dEf6hIj9kLm2nOp5qRs8t';
  const GITHUB = 'ghp_' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8';
  const AWS = 'AKIA' + 'ABCDEFGH12345678';
  const GOOGLE = 'AIza' + 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q';
  const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';

  it.each([
    ['OpenAI', OPENAI], ['Anthropic', ANTHROPIC], ['GitHub', GITHUB],
    ['AWS', AWS], ['Google', GOOGLE], ['JWT', JWT],
  ])('%s 키 탐지 (점수 1.0)', (_name, key) => {
    const d = find(`설정: ${key} 이거 왜 안 돼요?`, 'apiKey');
    expect(d?.text).toBe(key);
    expect(d?.score).toBe(1);
  });

  it('Anthropic 키를 OpenAI 로 잘못 보지 않음', () => {
    expect(find(ANTHROPIC, 'apiKey')?.reason).toContain('Anthropic');
  });

  it('.env 형식 할당은 값만 탐지', () => {
    const text = 'DB_HOST=localhost\nDB_PASSWORD=Xk29fLq8Zt71Pw\nAPI_KEY="9f8A7b6C5d4E3f2G"';
    const found = detect(text).filter((d) => d.type === 'apiKey').map((d) => d.text);
    expect(found).toEqual(['Xk29fLq8Zt71Pw', '9f8A7b6C5d4E3f2G']);
  });

  it.each([
    'API_KEY=your_api_key_here',
    'token: xxxxxxxxxxxxxxxxxxxx',
    'password = changeme123456',
    '토큰 비용이 얼마인가요',
  ])('탐지 안 함: %s', (s) => expect(types(s)).not.toContain('apiKey'));

  it('마스킹은 접두사만 남김', () => {
    expect(maskAll(`키는 ${OPENAI} 입니다`)).toBe('키는 sk-proj-**** 입니다');
  });

  it('키 안의 숫자를 전화번호·카드로 잘못 잡지 않음', () => {
    expect(types(`${GITHUB} 01012345678`)).toEqual(['apiKey', 'phone']);
  });
});

describe('여러 종류가 섞인 입력', () => {
  it('각 항목을 따로 탐지하고 한 번에 마스킹', () => {
    const text = '연락처 010-1234-5678, 신한 110-123-456789, 123가4567';
    expect(types(text)).toEqual(['phone', 'account', 'vehicle']);
    expect(maskAll(text)).toBe('연락처 010-****-****, 신한 ***-***-**6789, 123가****');
  });

  it('계좌번호 바로 뒤에 공백으로 차량번호가 와도 둘 다 탐지', () => {
    expect(types('신한 110-123-456789 123가4567')).toEqual(['account', 'vehicle']);
  });
});
