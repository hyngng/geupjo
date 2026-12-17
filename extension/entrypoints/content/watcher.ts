// 설계 문서 5-3 입력 감시와 선검사
// - IME(한글) 조합 중에는 실행하지 않는다
// - 입력이 멈추면(idleDelayMs) 바뀐 문장만 검사하고 캐시한다
// - 동기 L1·규칙 L2와 로컬 NER을 브라우저 안에서 실행한다.

import { browser } from 'wxt/browser';
import { readEditorText } from '../../src/adapters/editor';
import type { Detection } from '../../src/shared/types';
import type { Message, NerResponse } from '../../src/shared/messages';
import { detectSync, filterAndMerge, splitSentences } from '../../src/engine';
import { decodeNerTokens } from '../../src/engine/ner';
import { isDomainAllowlisted } from '../../src/shared/domain';
import type { DocumentState } from './state';
import { interruptTextTransition } from './ui';
import { isExtensionEditorWrite } from '../../src/adapters/editor-write';

/** 확장 패키지에 포함된 ONNX 모델만 offscreen 문서에서 실행한다. */
export const NER_ENABLED = true;

export function watchInput(input: HTMLElement, doc: DocumentState): () => void {
  let composing = false;
  let timer: number | undefined;
  let observer: MutationObserver | null = null;

  // 확장이 쓴 글자라면 draft.renderedText와 같으므로 남기고, 사용자가 직접 고친 글자면 폐기한다.
  function discardStaleDraft() {
    const draft = doc.draft;
    if (!draft || readEditorText(input) === draft.renderedText) return;
    doc.draft = null;
  }

  function schedule() {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = undefined;
      void analyze(input, doc);
    }, doc.settings.idleDelayMs);
  }

  const onFocus = () => {
    browser.runtime.sendMessage({ target: 'background', kind: 'NER_WARMUP' } satisfies Message).catch(() => {});
  };
  const onCompositionStart = () => {
    composing = true;
    if (interruptTextTransition(input)) {
      doc.writeToken += 1;
      doc.draft = null;
    }
  };
  const onCompositionEnd = () => { composing = false; discardStaleDraft(); schedule(); };
  const onInput = (e: Event) => {
    if (isExtensionEditorWrite(input)) return;
    if (composing || (e as InputEvent).isComposing) return;
    if (e.isTrusted && interruptTextTransition(input)) {
      doc.writeToken += 1; // 이미 예약된 선택의 완료 처리는 사용자 입력을 덮지 않게 한다.
      doc.draft = null;
    }
    if (!e.isTrusted && doc.pendingWrites > 0) return; // 확장 자신의 중간 입력은 분석하지 않는다
    discardStaleDraft();
    schedule();
  };
  // Paste is observed explicitly as well as through input: some editors delay or omit input
  // while normalizing clipboard content. Read only the text committed to the editor, never clipboardData.
  const onPaste = () => {
    if (composing) return;
    window.setTimeout(() => {
      if (!input.isConnected) return;
      if (interruptTextTransition(input)) {
        doc.writeToken += 1;
        doc.draft = null;
      }
      discardStaleDraft();
      schedule();
    }, 0);
  };

  if (NER_ENABLED) input.addEventListener('focus', onFocus, { once: true });
  input.addEventListener('compositionstart', onCompositionStart);
  input.addEventListener('compositionend', onCompositionEnd);
  input.addEventListener('input', onInput);
  input.addEventListener('paste', onPaste);

  // 편집기가 input 이벤트 없이 DOM을 바꾸는 경우(전송 후 비우기, 사이트의 초안 교체)도 현재 텍스트 기준으로 맞춘다.
  // 타이핑·조합·확장 쓰기가 진행 중일 때는 각 경로가 이미 처리하므로 건드리지 않는다.
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) {
    observer = new MutationObserver(() => {
      if (composing || timer !== undefined || doc.pendingWrites > 0 || !input.isConnected) return;
      if (readEditorText(input) === (doc.draft?.renderedText ?? doc.text)) return;
      discardStaleDraft();
      analyzeSync(input, doc);
    });
    observer.observe(input, { childList: true, subtree: true, characterData: true });
  }

  return () => {
    clearTimeout(timer);
    input.removeEventListener('focus', onFocus);
    input.removeEventListener('compositionstart', onCompositionStart);
    input.removeEventListener('compositionend', onCompositionEnd);
    input.removeEventListener('input', onInput);
    input.removeEventListener('paste', onPaste);
    observer?.disconnect();
  };
}

function protectionActive(doc: DocumentState): boolean {
  return doc.settings.enabled && !isDomainAllowlisted(location.hostname, doc.settings.domainAllowlist);
}

/**
 * 동기 부분만 실행한다. 전송 경로에서도 선택을 적용하기 직전에 기준 텍스트를 맞추기 위해 쓴다.
 * NER이 꺼져 있으면 analyze()와 결과가 같다.
 */
export function analyzeSync(input: HTMLElement, doc: DocumentState): void {
  if (doc.pendingWrites > 0) return; // 쓰기 도중의 중간 글자를 기준으로 삼지 않는다
  const text = readEditorText(input);
  if (doc.draft && text !== doc.draft.renderedText) doc.draft = null; // 다른 곳에서 글자가 바뀜

  if (!protectionActive(doc)) {
    doc.version += 1; // 처리 중인 비동기 탐지 결과를 무효화한다.
    doc.pendingL2 = false;
    doc.text = text;
    doc.detections = [];
    doc.cache.clear();
    doc.onChange(input);
    return;
  }

  if (doc.text !== text) doc.version += 1;
  doc.text = text;

  const sentences = splitSentences(text);
  const missing = sentences.filter((s) => !doc.cache.has(s.text));

  // 바뀐 문장만 L1·규칙. 동일 문장의 로컬 NER 결과가 있으면 함께 병합한다.
  for (const s of missing) {
    const rules = detectSync(s.text, doc.options());
    const ner = doc.nerCache.get(s.text) ?? [];
    doc.cache.set(s.text, filterAndMerge([...rules, ...ner], doc.options()));
  }
  doc.detections = collect(sentences, doc);
  doc.onChange(input);
}

/** 전송 경로에서도 재사용: 캐시에 없는 문장만 추가로 검사 */
export async function analyze(input: HTMLElement, doc: DocumentState, waitL2 = false) {
  analyzeSync(input, doc);
  if (!NER_ENABLED || !protectionActive(doc)) return;

  const sentences = splitSentences(doc.text);
  const pending = new Set<Promise<void>>();
  for (const sentence of sentences) {
    const inflight = doc.nerPending.get(sentence.text);
    if (inflight) pending.add(inflight);
  }
  const missing = sentences.filter((s) => !doc.nerCache.has(s.text) && !doc.nerPending.has(s.text));
  if (!missing.length) {
    if (waitL2 && pending.size) await Promise.allSettled(pending);
    return;
  }
  const version = doc.version;
  const reqId = crypto.randomUUID();
  const req = browser.runtime.sendMessage({
    target: 'background', kind: 'NER_REQUEST',
    reqId, docId: doc.docId, version,
    sentences: missing.map((s) => s.text),
  } satisfies Message) as Promise<NerResponse | null>;

  let task: Promise<void>;
  task = req.then((res) => {
    if (!res || res.reqId !== reqId || res.docId !== doc.docId || res.version !== version || doc.version !== version) return;
    const found = new Map(missing.map((s) => [s.text, [] as Detection[]]));
    for (const entity of res.entities) {
      const sentence = missing[entity.sentence]?.text;
      if (sentence === undefined || entity.start < 0 || entity.end <= entity.start || entity.end > sentence.length) continue;
      found.get(sentence)?.push({
        type: entity.type, level: 'L2', start: entity.start, end: entity.end,
        text: sentence.slice(entity.start, entity.end), score: entity.score, reason: '로컬 NER 모델', source: 'ner',
      });
    }
    for (const sentence of missing) {
      const modelDetections = found.get(sentence.text) ?? [];
      doc.nerCache.set(sentence.text, modelDetections);
      const base = doc.cache.get(sentence.text) ?? detectSync(sentence.text, doc.options());
      doc.cache.set(sentence.text, filterAndMerge([...base, ...modelDetections], doc.options()));
    }
    doc.detections = collect(splitSentences(doc.text), doc);
    doc.onChange(input);
  }).catch(() => {
    // 모델 오류는 기존 규칙 탐지로 계속 진행한다.
  }).finally(() => {
    for (const sentence of missing) if (doc.nerPending.get(sentence.text) === task) doc.nerPending.delete(sentence.text);
    doc.pendingL2 = doc.nerPending.size > 0;
    if (input.isConnected) doc.onChange(input);
  });
  for (const sentence of missing) doc.nerPending.set(sentence.text, task);
  pending.add(task);
  doc.pendingL2 = true;
  if (waitL2) await Promise.allSettled(pending);
}

/** 문장별 캐시 결과를 전체 텍스트 위치로 바꿔 모은다 */
function collect(sentences: { text: string; offset: number }[], doc: DocumentState): Detection[] {
  return sentences.flatMap((s) =>
    (doc.cache.get(s.text) ?? []).map((d) => ({ ...d, start: d.start + s.offset, end: d.end + s.offset })),
  );
}
