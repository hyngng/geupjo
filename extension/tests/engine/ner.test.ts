// L2 NER 출력 해석(src/engine/l2/ner.ts)과 L2 종류 마스킹·일반화
// 마지막 묶음은 public/models/l2 에 모델 파일이 있을 때만 실제 모델로 확인한다 (없으면 건너뜀)
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeBio, nerScore, refineSpans, tokenOffsets, toDetection, type NerSpan } from '../../src/engine/l2/ner';
import { judge } from '../../src/engine';
import { applyChoices, ReplacementMap } from '../../src/engine/transform';
import type { Detection } from '../../src/shared/types';

const ID2LABEL = { 0: 'O', 1: 'B-NAME', 2: 'I-NAME', 3: 'B-ADDRESS', 4: 'I-ADDRESS', 5: 'B-SCHOOL', 6: 'I-SCHOOL', 7: 'B-COMPANY', 8: 'I-COMPANY', 9: 'B-BIRTH', 10: 'I-BIRTH' };

/** 토큰별 정답 라벨 번호 → 그 라벨이 확률 p 가 되도록 만든 logits */
function logitsFor(labels: number[], p = 0.95): number[] {
  const n = 11;
  const other = Math.log((1 - p) / (n - 1));
  return labels.flatMap((l) => Array.from({ length: n }, (_, k) => (k === l ? Math.log(p) : other)));
}

describe('tokenOffsets: 토큰 → 원문 위치', () => {
  it('## 조각을 이어 붙이고 공백을 건너뜀', () => {
    const text = '저는 김민준입니다';
    const off = tokenOffsets(text, ['[CLS]', '저', '##는', '김', '##민', '##준', '##입니다', '[SEP]']);
    expect(off).toEqual([null, [0, 1], [1, 2], [3, 4], [4, 5], [5, 6], [6, 9], null]);
  });

  it('[UNK] 은 단어 끝까지 덮고 다음 토큰이 이어짐', () => {
    const text = '😀😀 안녕';
    expect(tokenOffsets(text, ['[UNK]', '안녕'])).toEqual([[0, 4], [5, 7]]);
  });

  it('맞지 않는 토큰은 null', () => {
    expect(tokenOffsets('abc', ['xyz'])).toEqual([null]);
  });
});

describe('decodeBio: BIO 라벨 → 구간', () => {
  const text = '저는 김민준입니다';
  const off = tokenOffsets(text, ['[CLS]', '저', '##는', '김', '##민', '##준', '##입니다', '[SEP]']);

  it('B-NAME I-NAME I-NAME 을 하나로 묶음', () => {
    const spans = decodeBio(off, logitsFor([0, 0, 0, 1, 2, 2, 0, 0]), 11, ID2LABEL);
    expect(spans).toHaveLength(1);
    expect(text.slice(spans[0]!.start, spans[0]!.end)).toBe('김민준');
    expect(spans[0]!.label).toBe('NAME');
    expect(spans[0]!.score).toBeCloseTo(0.95, 5);
  });

  it('종류가 바뀌면 새 구간', () => {
    const spans = decodeBio(off, logitsFor([0, 0, 0, 1, 2, 5, 0, 0]), 11, ID2LABEL);
    expect(spans.map((s) => s.label)).toEqual(['NAME', 'SCHOOL']);
  });

  it('구간 점수는 토큰 확신도의 평균', () => {
    const logits = [...logitsFor([0, 0, 0, 1], 0.95), ...logitsFor([2], 0.6), ...logitsFor([2, 0, 0], 0.95)];
    expect(decodeBio(off, logits, 11, ID2LABEL)[0]!.score).toBeCloseTo((0.95 + 0.6 + 0.95) / 3, 5);
  });
});

describe('refineSpans: 후처리', () => {
  const span = (text: string, part: string, label: NerSpan['label']): NerSpan => {
    const start = text.indexOf(part);
    return { label, start, end: start + part.length, score: 0.9 };
  };

  it('주소가 단어 중간에서 시작하면 단어 시작까지 넓힘 (판교역로)', () => {
    const t = '택배는 경기도 성남시 분당구 판교역로 235 3층으로';
    const [s] = refineSpans(t, [span(t, '역로 235', 'ADDRESS')]);
    expect(t.slice(s!.start, s!.end)).toBe('판교역로 235');
  });

  it('주소 외 종류는 단어 중간에서 시작하면 버림 (부르조아의 조)', () => {
    const t = '우리 부르조아가 왔다';
    expect(refineSpans(t, [span(t, '조', 'NAME')])).toEqual([]);
  });

  it('숫자 중간에서 끊기면 버림 (977대대의 97)', () => {
    const t = '977대대에서';
    expect(refineSpans(t, [span(t, '97', 'BIRTH')])).toEqual([]);
  });

  it('이미 가린 글자는 버림 (김**의 김, [이름1] 안쪽)', () => {
    const t = '친구 김**이랑 [이름1] 만나';
    expect(refineSpans(t, [span(t, '김', 'NAME')])).toEqual([]);
    expect(refineSpans(t, [span(t, '이름1', 'NAME')])).toEqual([]);
  });

  it('조사가 붙은 이름은 유지 (서희가의 서희)', () => {
    const t = '서희가 왔다';
    expect(refineSpans(t, [span(t, '서희', 'NAME')])).toHaveLength(1);
  });
});

describe('nerScore: 확신도 그대로', () => {
  it('0.8 이상 팝업, 0.5~0.8 확인 필요, 0.5 미만 버림', () => {
    expect(judge(toDetection('김민준', { label: 'NAME', start: 0, end: 3, score: 0.93 })!, 'normal')).toBe('popup');
    expect(judge(toDetection('김민준', { label: 'NAME', start: 0, end: 3, score: 0.7 })!, 'normal')).toBe('review');
    expect(nerScore(0.49)).toBeNull();
    expect(toDetection('복정동 495', { label: 'ADDRESS', start: 0, end: 8, score: 0.45 })).toBeNull();
  });

  it('근거 문구에 종류와 확신도', () => {
    const d = toDetection('김민준', { label: 'NAME', start: 0, end: 3, score: 0.93 })!;
    expect(d.reason).toBe('AI 모델이 이름(으)로 판단 (확신도 93%)');
    expect(d.level).toBe('L2');
  });
});

describe('L2 종류 마스킹·일반화', () => {
  const det = (text: string, part: string, type: Detection['type']): Detection => {
    const start = text.indexOf(part);
    return { type, level: 'L2', start, end: start + part.length, text: part, score: 0.9, reason: '' };
  };
  const apply = (text: string, ds: Detection[], choice: 'mask' | 'generalize') =>
    applyChoices(text, ds.map((d) => ({ detection: d, choice })), new ReplacementMap());

  const t = '저는 가천대학교 김민준이고 2003년 5월 12일생, 성남시 수정구 복정동 495에 살아요. 삼성전자 다녀요';
  const ds = [
    det(t, '가천대학교', 'school'), det(t, '김민준', 'name'), det(t, '2003년 5월 12일', 'birthdate'),
    det(t, '복정동 495', 'address'), det(t, '삼성전자', 'company'),
  ];

  it('마스킹', () => {
    expect(apply(t, ds, 'mask')).toBe('저는 [학교1] 김**이고 ****년 *월 **일생, 성남시 수정구 [주소1]에 살아요. [회사1] 다녀요');
  });

  it('일반화: 학교급, 연령대, 시·구는 남김', () => {
    const age = new Date().getFullYear() - 2003;
    const band = `${Math.floor(age / 10) * 10}대 ${age % 10 < 4 ? '초반' : age % 10 < 7 ? '중반' : '후반'}`;
    expect(apply(t, ds, 'generalize')).toBe(`저는 [대학교] [이름1]이고 ${band}생, 성남시 수정구 [상세주소]에 살아요. [회사] 다녀요`);
  });

  it.each([
    ['진명여고', '[고등학교]'], ['휘문중', '[중학교]'], ['상일초', '[초등학교]'], ['해솔유치원', '[유치원]'], ['카이스트', '[대학교]'],
  ])('학교급: %s → %s', (name, level) => {
    expect(apply(name, [det(name, name, 'school')], 'generalize')).toBe(level);
  });

  it.each([['생일 3월 14일', '3월 14일'], ['생일 0915', '0915']])('연도 없는 생일은 [생일]: %s', (text, part) => {
    expect(apply(text, [det(text, part, 'birthdate')], 'generalize')).toBe(text.replace(part, '[생일]'));
  });
});

// ───────── 실제 모델 (public/models/l2 가 있을 때만)
const MODEL_ROOT = path.resolve(__dirname, '../../public/models');
const HAS_MODEL = fs.existsSync(path.join(MODEL_ROOT, 'l2/onnx/model.onnx'));

describe.skipIf(!HAS_MODEL)('실제 L2 모델 (offscreen 과 같은 해석 코드)', () => {
  async function run(text: string) {
    const T = await import('@huggingface/transformers');
    T.env.allowRemoteModels = false;
    T.env.localModelPath = MODEL_ROOT + path.sep;
    const tok = await T.AutoTokenizer.from_pretrained('l2');
    const model = await T.AutoModelForTokenClassification.from_pretrained('l2', { dtype: 'fp32' });
    const vocab = JSON.parse(fs.readFileSync(path.join(MODEL_ROOT, 'l2/tokenizer.json'), 'utf8')).model.vocab as Record<string, number>;
    const id2token: string[] = [];
    for (const [k, v] of Object.entries(vocab)) id2token[v] = k;
    const enc = tok(text, { truncation: true, max_length: 512 });
    const tokens = Array.from(enc.input_ids.data as ArrayLike<bigint>, (id) => id2token[Number(id)]!);
    const { logits } = await model(enc);
    const spans = refineSpans(text, decodeBio(tokenOffsets(text, tokens), logits.data, logits.dims[2], ID2LABEL));
    return spans.map((s) => toDetection(text, s)).filter((d): d is Detection => d !== null);
  }

  it('자기소개 문장에서 학교·이름을 찾음', async () => {
    const ds = await run('안녕하세요 저는 가천대학교 컴퓨터공학과 3학년 김민준입니다.');
    expect(ds.map((d) => [d.type, d.text])).toEqual(
      expect.arrayContaining([['school', '가천대학교'], ['name', '김민준']]),
    );
  }, 30_000);

  it('개인정보 없는 문장은 아무것도 안 찾음', async () => {
    expect(await run('오늘 점심 뭐 먹지 추천 좀')).toEqual([]);
  }, 30_000);
});
