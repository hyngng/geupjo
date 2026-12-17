import { describe, expect, it } from 'vitest';
import { decodeNerTokens } from '../../src/engine/ner';
import { judge } from '../../src/engine';

describe('decodeNerTokens', () => {
  it('WordPiece 토큰을 원문 UTF-16 범위와 L2 종류로 묶는다', () => {
    const text = '제 이름은 홍테스트입니다.';
    const spans = decodeNerTokens(text, [
      { entity: 'O', score: 0.99, index: 1, word: '제' },
      { entity: 'O', score: 0.99, index: 2, word: '이름' },
      { entity: 'O', score: 0.99, index: 3, word: '##은' },
      { entity: 'B-NAME', score: 0.9, index: 4, word: '홍' },
      { entity: 'I-NAME', score: 0.8, index: 5, word: '##테스트' },
      { entity: 'O', score: 0.99, index: 6, word: '##입니다' },
    ]);

    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ type: 'name', start: 6, end: 10 });
    expect(spans[0]!.score).toBeCloseTo(0.9);
    expect(text.slice(spans[0]!.start, spans[0]!.end)).toBe('홍테스트');
  });

  it('다토큰 이름 점수는 산술 평균이 아니라 최댓값이며 보통·약함에서 표시된다', () => {
    const text = '제 이름은 가상인물입니다';
    const spans = decodeNerTokens(text, [
      { entity: 'O', score: 0.99, index: 1, word: '제' },
      { entity: 'O', score: 0.99, index: 2, word: '이름' },
      { entity: 'O', score: 0.99, index: 3, word: '##은' },
      { entity: 'B-NAME', score: 0.39, index: 4, word: '가상' },
      { entity: 'I-NAME', score: 0.63, index: 5, word: '##인' },
      { entity: 'I-NAME', score: 0.45, index: 6, word: '##물' },
      { entity: 'O', score: 0.99, index: 7, word: '##입니다' },
    ]);

    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ type: 'name', start: 6, end: 10 });
    expect(text.slice(spans[0]!.start, spans[0]!.end)).toBe('가상인물');
    expect(spans[0]!.score).toBeCloseTo(0.63);

    const detection = {
      type: 'name' as const, level: 'L2' as const, start: spans[0]!.start, end: spans[0]!.end,
      text: '가상인물', score: spans[0]!.score, reason: '로컬 NER 모델', source: 'ner' as const,
    };
    expect(judge(detection, 'normal')).toBe('review');
    expect(judge(detection, 'low')).toBe('protect');
    expect(judge({ ...detection, score: 0.45 }, 'normal')).toBe('review');
    expect(judge({ ...detection, score: 0.45 }, 'low')).toBe('protect');
    expect(judge({ ...detection, score: 0.45 }, 'high')).toBe('protect');
  });

  it('낮은 점수의 NER argmax 학교 구간도 클라이언트가 버리지 않는다', () => {
    const text = '예시학교';
    const spans = decodeNerTokens(text, [
      { entity: 'B-SCHOOL', score: 0.437, index: 1, word: '예시' },
      { entity: 'I-SCHOOL', score: 0.36, index: 2, word: '##학교' },
    ]);
    expect(spans).toEqual([{ type: 'school', start: 0, end: 4, score: 0.437 }]);

    const detection = {
      type: 'school' as const, level: 'L2' as const, start: 0, end: 4,
      text, score: spans[0]!.score, reason: '로컬 NER 모델', source: 'ner' as const,
    };
    expect(judge(detection, 'normal')).toBe('review');
    expect(judge(detection, 'low')).toBe('protect');
    expect(judge(detection, 'high')).toBe('protect');
  });

  it('주소·학교·회사·송장·생년월일 라벨을 generalization 타입에 맞춰 보존한다', () => {
    const spans = decodeNerTokens('주소 입니다 학교 회사 송장 생일', [
      { entity: 'B-ADDRESS', score: 0.9, index: 1, word: '주소' },
      { entity: 'O', score: 0.99, index: 2, word: '입니다' },
      { entity: 'B-SCHOOL', score: 0.8, index: 3, word: '학교' },
      { entity: 'B-COMPANY', score: 0.85, index: 4, word: '회사' },
      { entity: 'B-INVOICE', score: 0.88, index: 5, word: '송장' },
      { entity: 'B-BIRTH', score: 0.95, index: 6, word: '생일' },
    ]);

    expect(spans.map(({ type }) => type)).toEqual(['address', 'school', 'company', 'invoice', 'birthdate']);
    expect(spans.map(({ start, end }) => [start, end])).toEqual([[0, 2], [7, 9], [10, 12], [13, 15], [16, 18]]);
  });

  it('표면형이 원문에 없으면 엉뚱한 원문 구간으로 추정하지 않는다', () => {
    expect(decodeNerTokens('가짜 주소', [
      { entity: 'B-ADDRESS', score: 0.9, index: 1, word: '없는토큰' },
    ])).toEqual([]);
  });

  it('토크나이저가 제공한 원문 오프셋을 우선해 중복 표면형과 토큰 정규화의 위치 혼동을 막는다', () => {
    const text = '서울 서울';
    const spans = decodeNerTokens(text, [
      { entity: 'O', score: 0.99, index: 1, word: '서울', start: 0, end: 2 },
      { entity: 'B-ADDRESS', score: 0.91, index: 2, word: '[UNK]', start: 3, end: 5 },
    ]);

    expect(spans).toEqual([{ type: 'address', start: 3, end: 5, score: 0.91 }]);
    expect(text.slice(spans[0]!.start, spans[0]!.end)).toBe('서울');
  });

  it('잘못된 토크나이저 오프셋은 사용하지 않고 안전한 표면형 fallback을 쓴다', () => {
    expect(decodeNerTokens('제 이름은 테스트입니다', [
      { entity: 'B-NAME', score: 0.9, index: 1, word: '테스트', start: -1, end: 999 },
    ])).toEqual([{ type: 'name', start: 6, end: 9, score: 0.9 }]);
  });
});
