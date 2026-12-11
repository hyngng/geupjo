import type { PiiType } from '../shared/types';

export type NerEntityType = Extract<PiiType, 'name' | 'address' | 'school' | 'company' | 'birthdate'>;

export interface NerTokenPrediction {
  entity: string;
  score: number;
  index: number;
  word: string;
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

/** Transformers.js currently returns token indices and WordPiece strings, but no source offsets. */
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
    const piece = token.word.startsWith('##') ? token.word.slice(2) : token.word;
    if (!piece) continue;
    const start = text.indexOf(piece, cursor);
    if (start < 0) { flush(); continue; }
    const end = start + piece.length;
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
