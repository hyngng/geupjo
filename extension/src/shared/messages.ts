// 설계 문서 7장: 컴포넌트 간 메시지 형식
// content ↔ background ↔ offscreen 은 모두 browser.runtime 메시지로 주고받고,
// target 필드로 받는 쪽을 구분한다.

import type { Choice } from '../engine/transform';
import type { StatEntry } from './stats';
import type { NerEntityType } from '../engine/ner';

export interface NerEntity {
  sentence: number;
  start: number;
  end: number;
  type: NerEntityType;
  score: number;
}

export type Message =
  | { target: 'background'; kind: 'NER_REQUEST'; reqId: string; docId: string; version: number; sentences: string[] }
  | { target: 'offscreen'; kind: 'NER_REQUEST'; reqId: string; docId: string; version: number; sentences: string[] }
  | { target: 'background'; kind: 'NER_WARMUP' }
  | { target: 'offscreen'; kind: 'NER_WARMUP' }
  | { target: 'background'; kind: 'PDF_TEXT_REQUEST'; reqId: string; bytes: ArrayBuffer }
  | { target: 'offscreen'; kind: 'PDF_TEXT_REQUEST'; reqId: string; bytes: ArrayBuffer }
  /** 전송 직후 처리 개수 기록. 사이트는 보낸 탭 주소에서 background 가 직접 읽는다. */
  | { target: 'background'; kind: 'STATS_RECORD'; entries: StatEntry[] }
  | { target: 'content'; kind: 'APPLY_ALL'; choice: Choice };

/** 단축키 이름 → 적용할 선택. wxt.config.ts 의 commands 와 이름을 맞춘다. */
export const COMMAND_CHOICES: Record<string, Choice> = {
  '01-restore-all': 'keep',
  '02-mask-all': 'mask',
  '03-generalize-all': 'generalize',
};

export interface NerResponse {
  reqId: string;
  docId: string;
  version: number;
  entities: NerEntity[];
}

export type NerStatus = { state: 'loading' | 'ready' | 'error'; loadMs?: number; error?: string };
