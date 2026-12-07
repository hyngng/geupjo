import { describe, expect, it } from 'vitest';
import { detectSync, splitSentences } from '../../src/engine';
import { DEFAULT_SETTINGS } from '../../src/shared/storage';

const opts = { enabledTypes: DEFAULT_SETTINGS.enabledTypes, exceptions: [], sessionIgnored: new Set<string>() };

/** 확장(watcher.ts)과 같은 방식: 문장으로 나눈 뒤 문장마다 탐지하고 전체 위치로 바꾼다 */
const detectBySentence = (text: string) =>
  splitSentences(text).flatMap((s) =>
    detectSync(s.text, opts).map((d) => ({ ...d, start: d.start + s.offset, end: d.end + s.offset })),
  );

describe('문장 분리', () => {
  it('. ! ? 뒤에 공백이 오면 나눈다', () => {
    expect(splitSentences('안녕하세요. 반가워요! 뭐해요?').map((s) => s.text.trim()))
      .toEqual(['안녕하세요.', '반가워요!', '뭐해요?']);
  });

  it('줄바꿈으로 나누고 줄바꿈 문자는 넣지 않는다', () => {
    expect(splitSentences('첫 줄\n둘째 줄').map((s) => s.text)).toEqual(['첫 줄', '둘째 줄']);
  });

  it.each(['hong@gmail.com', '010.1234.5678', '평점 3.5점', 'www.naver.com'])(
    '점 뒤에 글자가 붙으면 나누지 않는다: %s',
    (s) => expect(splitSentences(s)).toHaveLength(1),
  );

  it('offset 이 원문 위치와 맞는다', () => {
    const text = '첫 문장.  둘째 문장\n셋째';
    for (const s of splitSentences(text)) expect(text.slice(s.offset, s.offset + s.text.length)).toBe(s.text);
  });

  it('빈 문장은 버린다', () => {
    expect(splitSentences('\n\n  \n')).toEqual([]);
  });
});

describe('문장 분리 후 탐지 (확장 실제 경로)', () => {
  it('이메일이 잘리지 않고 탐지된다', () => {
    const text = '홍길동 010-1234-5678 hong@gmail.com 으로 연락주세요';
    const found = detectBySentence(text);
    expect(found.map((d) => d.type)).toEqual(expect.arrayContaining(['phone', 'email']));
    const email = found.find((d) => d.type === 'email')!;
    expect(text.slice(email.start, email.end)).toBe('hong@gmail.com');
  });

  it('문장 끝 마침표 앞의 이메일도 탐지된다', () => {
    const found = detectBySentence('메일은 hong@gmail.com. 감사합니다.');
    expect(found.find((d) => d.type === 'email')?.text).toBe('hong@gmail.com');
  });

  it('여러 줄 입력에서도 위치가 맞다', () => {
    const text = '안녕하세요.\n제 번호는 010-1234-5678이에요';
    const phone = detectBySentence(text).find((d) => d.type === 'phone')!;
    expect(text.slice(phone.start, phone.end)).toMatch(/010-1234-5678/);
  });
});
