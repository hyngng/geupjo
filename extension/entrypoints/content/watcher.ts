// 설계 문서 5-3 입력 감시와 선검사
// - IME(한글) 조합 중에는 실행하지 않는다
// - 입력이 멈추면(idleDelayMs) 바뀐 문장만 검사하고 캐시한다
// - 동기 L1·규칙 L2는 브라우저 안에서 바로 실행하고,
//   L2(NER 모델)는 백그라운드 → offscreen 으로 요청한다. 결과는 문장 단위로 캐시에 합친다

import { readEditorText } from '../../src/adapters/editor';
import type { Detection } from '../../src/shared/types';
import type { NerResult } from '../../src/shared/messages';
import { detectSync, filterAndMerge, splitSentences } from '../../src/engine';
import { toDetection } from '../../src/engine/l2/ner';
import { sendToBackground } from './runtime';
import { isDomainAllowlisted } from '../../src/shared/domain';
import type { DocumentState } from './state';
import { interruptTextTransition } from './ui';

/** L2 모델(offscreen) 사용 여부. 모델 파일이 없으면 오류만 나고 L1·규칙은 그대로 동작한다 (fail-open) */
export const NER_ENABLED = true;

export function watchInput(input: HTMLElement, doc: DocumentState) {
  let composing = false;
  let timer: number | undefined;

  if (NER_ENABLED) {
    // 입력창을 누르는 순간 모델을 미리 불러와 첫 검사 지연을 줄인다
    input.addEventListener('focus', () => {
      void sendToBackground({ target: 'background', kind: 'NER_WARMUP' });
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

  if (doc.text !== text) doc.version += 1;
  doc.text = text;

  const sentences = splitSentences(text);
  const missing = sentences.filter((s) => !doc.cache.has(s.text));

  // 바뀐 문장만 L1·규칙 (목표 10ms 이내). 같은 문장의 모델 결과가 있으면 함께 합친다.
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
  if (!NER_ENABLED || !doc.settings.enabled || isDomainAllowlisted(location.hostname, doc.settings.domainAllowlist)) return;

  // L2(NER): 아직 모델 검사를 안 받았고, 지금 요청 중도 아닌 문장만 보낸다
  const sentences = splitSentences(doc.text);
  const need = [...new Set(sentences.map((s) => s.text))].filter((t) => !doc.nerCache.has(t) && !doc.l2InFlight.has(t));
  if (need.length > 0) {
    need.forEach((t) => doc.l2InFlight.add(t));
    doc.pendingL2 = true;
    // 확장이 새로고침돼 연결이 끊긴 탭이면 undefined → L1 만으로 계속 동작
    const req = sendToBackground<NerResult>({
      target: 'background', kind: 'NER_REQUEST',
      reqId: crypto.randomUUID(), docId: doc.docId, version: doc.version,
      sentences: need,
    }).then((res) => applyL2(input, doc, need, res));
    doc.l2Requests.add(req);
    void req.finally(() => doc.l2Requests.delete(req));
  }

  // 전송 경로: 진행 중인 모든 L2 요청이 끝날 때까지 (타임아웃은 sendHook 이 건다)
  if (waitL2) await Promise.all([...doc.l2Requests]);
}

/**
 * L2 결과를 문장 캐시에 합친다.
 * 입력이 그사이 바뀌어도 결과는 "그 문장"에 대한 것이므로 버리지 않는다.
 */
function applyL2(input: HTMLElement, doc: DocumentState, sent: string[], res: NerResult | undefined) {
  sent.forEach((t) => doc.l2InFlight.delete(t));
  doc.pendingL2 = doc.l2InFlight.size > 0;

  if (!res || res.error) {
    // 모델을 못 불러왔거나 오류: L1 결과만으로 계속 동작 (fail-open). 다음 검사 때 다시 시도한다
    if (res?.error) console.warn('[개인정보 지킴이] 정밀 검사(L2)를 하지 못했어요:', res.error);
    return;
  }

  sent.forEach((sentence, i) => {
    const l2 = res.entities
      .filter((e) => e.sentence === i)
      .map((e) => toDetection(sentence, e))
      .filter((d): d is Detection => d !== null);
    // 모델 원본 결과는 따로 보관: 설정·예외가 바뀌어도 모델을 다시 돌리지 않고 다시 합친다
    doc.nerCache.set(sentence, l2);
    if (l2.length === 0) return;
    const l1 = doc.cache.get(sentence) ?? detectSync(sentence, doc.options());
    doc.cache.set(sentence, filterAndMerge([...l1, ...l2], doc.options()));
  });

  // 선택을 바꾸는 중(draft)에는 기준 텍스트가 고정돼 있으므로 화면만 다음 분석 때 맞춘다
  if (doc.pendingWrites > 0) return;
  doc.detections = collect(splitSentences(doc.text), doc);
  // TODO(L3 담당): doc.detections 로 준식별자 점수 계산 후 경고 추가
  doc.onChange(input);
}

/** 문장별 캐시 결과를 전체 텍스트 위치로 바꿔 모은다 */
function collect(sentences: { text: string; offset: number }[], doc: DocumentState): Detection[] {
  return sentences.flatMap((s) =>
    (doc.cache.get(s.text) ?? []).map((d) => ({ ...d, start: d.start + s.offset, end: d.end + s.offset })),
  );
}
