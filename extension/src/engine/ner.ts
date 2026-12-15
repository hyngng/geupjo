import type { PiiType } from '../shared/types';

export type NerEntityType = Extract<PiiType, 'name' | 'address' | 'school' | 'company' | 'birthdate'>;

export interface NerTokenPrediction {
  entity: string;
  score: number;
  index: number;
  word: string;
  /** Token-classification pipeline provides offsets for fast-tokenizer outputs. */
  start?: number;
  end?: number;
}

export interface NerSpan {
  type: NerEntityType;
  start: number;
  end: number;
  score: number;
}

const LABEL_TYPES: Record<string, NerEntityType> = {
  NAME: 'name', ADDRESS: 'address', SCHOOL: 'school', COMPANY: 'company', BIRTH: 'birthdate',
};

/** Prefer tokenizer source offsets; fall back to monotonic WordPiece matching for older runtimes. */
export function decodeNerTokens(text: string, predictions: NerTokenPrediction[]): NerSpan[] {
  const tokens = [...predictions].sort((a, b) => a.index - b.index);
  const spans: NerSpan[] = [];
  let cursor = 0;
  let current: { type: NerEntityType; start: number; end: number; score: number; count: number; lastIndex: number } | null = null;

  const flush = () => {
    if (current) spans.push({ type: current.type, start: current.start, end: current.end, score: current.score / current.count });
    current = null;
  };

  for (const token of tokens) {
    const hasOffsets = Number.isInteger(token.start) && Number.isInteger(token.end) &&
      token.start! >= cursor && token.end! > token.start! && token.end! <= text.length;
    let start: number;
    let end: number;
    if (hasOffsets) {
      start = token.start!;
      end = token.end!;
    } else {
      const piece = token.word.startsWith('##') ? token.word.slice(2) : token.word;
      if (!piece) continue;
      start = text.indexOf(piece, cursor);
      if (start < 0) { flush(); continue; }
      end = start + piece.length;
    }
    cursor = end;

    const [prefix = 'I', label = ''] = token.entity.split('-', 2);
    const type = LABEL_TYPES[label];
    if (!type) { flush(); continue; }

    const beginsEntity = prefix === 'B' || current === null || current.type !== type || token.index !== current.lastIndex + 1;
    if (beginsEntity) flush();
    if (!current) current = { type, start, end, score: token.score, count: 1, lastIndex: token.index };
    else {
      current.end = end;
      current.score += token.score;
      current.count += 1;
      current.lastIndex = token.index;
    }
  }
  flush();
  return spans;
}
