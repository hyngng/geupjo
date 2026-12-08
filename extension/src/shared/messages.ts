import { browser } from 'wxt/browser';
// 설계 문서 7장: 컴포넌트 간 메시지 형식
// content ↔ background ↔ offscreen 은 모두 browser.runtime 메시지로 주고받고,
// target 필드로 받는 쪽을 구분한다.

import type { Action, PiiType, Settings } from './types';

import type { NerSpan } from '../engine/l2/ner';

/** offscreen 이 돌려주는 구간. sentence 는 요청한 sentences 배열의 위치 */
export interface NerEntity extends NerSpan {
  sentence: number;
}

export type Message =
  | { target: 'background'; kind: 'NER_REQUEST'; reqId: string; docId: string; version: number; sentences: string[] }
  | { target: 'offscreen'; kind: 'NER_REQUEST'; reqId: string; docId: string; version: number; sentences: string[] }
  | { target: 'background'; kind: 'NER_WARMUP' }
  | { target: 'offscreen'; kind: 'NER_WARMUP' }
  | { target: 'background'; kind: 'DETECTION_COUNT'; count: number }
  | { target: 'background'; kind: 'GET_TAB_COUNT'; tabId: number }
  | { target: 'background'; kind: 'LOG_PROTECTION'; domain: string; type: PiiType; action: Action }
  | { target: 'content'; kind: 'SETTINGS_CHANGED'; settings: Settings };

export interface NerResponse {
  reqId: string;
  docId: string;
  version: number;
  entities: NerEntity[];
}

export type NerStatus = { state: 'loading' | 'ready' | 'error'; loadMs?: number; error?: string };

/** offscreen 응답. 모델을 불러오지 못하면 error 를 채우고 entities 는 비운다 */
export interface NerResult extends NerResponse {
  error?: string;
  inferMs?: number;
}

/** 타입이 맞는 메시지만 보내도록 감싼 함수 */
export function send<T = unknown>(msg: Message): Promise<T> {
  return browser.runtime.sendMessage(msg) as Promise<T>;
}
