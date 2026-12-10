// 설계 문서 5-3 입력 감시와 선검사
// - IME(한글) 조합 중에는 실행하지 않는다
// - 입력이 멈추면(idleDelayMs) 바뀐 문장만 검사하고 캐시한다
// - 동기 L1·규칙 L2는 브라우저 안에서 실행한다. NER 연결 전까지 offscreen 요청은 하지 않는다.

import { browser } from 'wxt/browser';
import { readEditorText } from '../../src/adapters/editor';
import type { Detection } from '../../src/shared/types';
import type { Message, NerResponse } from '../../src/shared/messages';
import { detectSync, filterAndMerge, splitSentences } from '../../src/engine';
import { isDomainAllowlisted } from '../../src/shared/domain';
import type { DocumentState } from './state';
import { interruptTextTransition } from './ui';

/** NER 실행 파일·모델이 확장에 포함되기 전까지 비활성화한다. */
export const NER_ENABLED = false;

export function watchInput(input: HTMLElement, doc: DocumentState) {
  let composing = false;
  let timer: number | undefined;

  if (NER_ENABLED) {
    input.addEventListener('focus', () => {
      browser.runtime.sendMessage({ target: 'background', kind: 'NER_WARMUP' } satisfies Message).catch(() => {});
    }, { once: true });
  }

  input.addEventListener('compositionstart', () => {
    composing = true;
    if (interruptTextTransition(input)) {
      doc.writeToken += 1;
      doc.draft = null;
    }
  });
  input.addEventListener('compositionend', () => { composing = false; discardStaleDraft(); schedule(); });
  input.addEventListener('input', (e) => {
    if (composing || (e as InputEvent).isComposing) return;
    if (e.isTrusted && interruptTextTransition(input)) {
      doc.writeToken += 1; // 이미 예약된 선택의 완료 처리는 사용자 입력을 덮지 않게 한다.
      doc.draft = null;
    }
    if (!e.isTrusted && doc.pendingWrites > 0) return; // 확장 자신의 중간 입력은 분석하지 않는다
    discardStaleDraft();
    schedule();
  });

  // 확장이 쓴 글자라면 draft.renderedText와 같으므로 남기고, 사용자가 직접 고친 글자면 폐기한다.
  function discardStaleDraft() {
    const draft = doc.draft;
    if (!draft || readEditorText(input) === draft.renderedText) return;
    doc.draft = null;
  }

  function schedule() {
    clearTimeout(timer);
    timer = window.setTimeout(() => void analyze(input, doc), doc.settings.idleDelayMs);
  }
}

/**
 * 동기 부분만 실행한다. 전송 경로에서도 선택을 적용하기 직전에 기준 텍스트를 맞추기 위해 쓴다.
 * NER이 꺼져 있으면 analyze()와 결과가 같다.
 */
export function analyzeSync(input: HTMLElement, doc: DocumentState): void {
  if (doc.pendingWrites > 0) return; // 쓰기 도중의 중간 글자를 기준으로 삼지 않는다
  const text = readEditorText(input);
  if (doc.draft && text !== doc.draft.renderedText) doc.draft = null; // 다른 곳에서 글자가 바뀜

  if (!doc.settings.enabled || isDomainAllowlisted(location.hostname, doc.settings.domainAllowlist)) {
    doc.version += 1; // 처리 중인 비동기 탐지 결과를 무효화한다.
    doc.pendingL2 = false;
    doc.text = text;
    doc.detections = [];
    doc.cache.clear();
    doc.onChange(input);
    return;
  }

  doc.text = text;
  doc.version += 1;

  const sentences = splitSentences(text);
  const missing = sentences.filter((s) => !doc.cache.has(s.text));

  // 바뀐 문장만 L1·규칙 (목표 10ms 이내)
  for (const s of missing) doc.cache.set(s.text, detectSync(s.text, doc.options()));
  doc.detections = collect(sentences, doc);
  doc.onChange(input);
}

/** 전송 경로에서도 재사용: 캐시에 없는 문장만 추가로 검사 */
export async function analyze(input: HTMLElement, doc: DocumentState, waitL2 = false) {
  analyzeSync(input, doc);
  if (!NER_ENABLED || doc.detections.length === 0) return;

  const sentences = splitSentences(doc.text);
  const missing = sentences.filter((s) => !doc.cache.has(s.text));
  if (missing.length === 0) return;
  const version = doc.version;
  doc.pendingL2 = true;
  const req = browser.runtime.sendMessage({
    target: 'background', kind: 'NER_REQUEST',
    reqId: crypto.randomUUID(), docId: doc.docId, version,
    sentences: missing.map((s) => s.text),
  } satisfies Message) as Promise<NerResponse | null>;

  const apply = (res: NerResponse | null) => {
    doc.pendingL2 = false;
    if (!res || res.version !== doc.version) return; // 입력이 이미 바뀜 → 버림
    res.entities.forEach((e) => {
      const sentence = missing[e.sentence]?.text;
      if (sentence === undefined) return;
      const l2: Detection = {
        type: e.label === 'PS' ? 'name' : e.label === 'LC' ? 'address' : 'company', // TODO: 학교/회사 구분 규칙
        level: 'L2', start: e.start, end: e.end, text: sentence.slice(e.start, e.end),
        score: e.score, reason: 'NER 모델',
      };
      const merged = filterAndMerge([...(doc.cache.get(sentence) ?? []), l2], doc.options());
      doc.cache.set(sentence, merged);
    });
    doc.detections = collect(splitSentences(doc.text), doc);
    // TODO(L3 담당): doc.detections 로 준식별자 점수 계산 후 경고 추가
    doc.onChange(input);
  };

  if (waitL2) apply(await req.catch(() => null));
  else void req.then(apply).catch(() => { doc.pendingL2 = false; });
}

/** 문장별 캐시 결과를 전체 텍스트 위치로 바꿔 모은다 */
function collect(sentences: { text: string; offset: number }[], doc: DocumentState): Detection[] {
  return sentences.flatMap((s) =>
    (doc.cache.get(s.text) ?? []).map((d) => ({ ...d, start: d.start + s.offset, end: d.end + s.offset })),
  );
}
