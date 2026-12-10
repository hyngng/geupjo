// 설계 문서 5-3 입력 감시와 선검사
// - IME(한글) 조합 중에는 실행하지 않는다
// - 입력이 멈추면(idleDelayMs) 바뀐 문장만 검사하고 캐시한다
// - L2(NER)는 백그라운드 → offscreen 으로 요청한다. 결과는 문장 단위로 캐시에 합친다

import type { SiteAdapter } from '../../src/adapters/types';
import type { Detection } from '../../src/shared/types';
import type { NerResult } from '../../src/shared/messages';
import { detectSync, filterAndMerge, splitSentences } from '../../src/engine';
import { toDetection } from '../../src/engine/l2/ner';
import type { DocumentState } from './state';
import { sendToBackground } from './runtime';

/** L2 모델(offscreen) 사용 여부. 모델 파일이 없으면 오류만 나고 L1 은 그대로 동작한다 (fail-open) */
export const NER_ENABLED = true;

export function watchInput(input: HTMLElement, adapter: SiteAdapter, doc: DocumentState) {
  let composing = false;
  let timer: number | undefined;

  if (NER_ENABLED) {
    // 입력창을 누르는 순간 모델을 미리 불러와 첫 검사 지연을 줄인다
    input.addEventListener('focus', () => {
      void sendToBackground({ target: 'background', kind: 'NER_WARMUP' });
    }, { once: true });
  }

  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; schedule(); });
  input.addEventListener('input', (e) => {
    if (composing || (e as InputEvent).isComposing) return;
    schedule();
  });

  function schedule() {
    clearTimeout(timer);
    timer = window.setTimeout(() => void analyze(input, adapter, doc), doc.settings.idleDelayMs);
  }
}

/** 전송 경로에서도 재사용: 캐시에 없는 문장만 추가로 검사 */
export async function analyze(input: HTMLElement, adapter: SiteAdapter, doc: DocumentState, waitL2 = false) {
  if (!doc.settings.enabled || doc.settings.domainAllowlist.includes(location.hostname)) {
    // 설정에서 껐으면 밑줄·배지도 지운다
    if (doc.detections.length > 0) { doc.detections = []; doc.onChange(input); }
    return;
  }
  const text = adapter.readText(input);
  doc.text = text;
  ++doc.version;

  const sentences = splitSentences(text);

  // 1) 동기 탐지: 바뀐 문장만 L1·규칙 (목표 10ms 이내)
  for (const s of sentences) {
    if (!doc.cache.has(s.text)) doc.cache.set(s.text, detectSync(s.text, doc.options()));
  }
  doc.detections = collect(sentences, doc);
  doc.onChange(input);

  // 2) L2(NER): 아직 모델 검사를 안 받았고, 지금 요청 중도 아닌 문장만 보낸다
  if (!NER_ENABLED) return;
  const need = [...new Set(sentences.map((s) => s.text))].filter((t) => !doc.l2Done.has(t) && !doc.l2InFlight.has(t));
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
 * (예전에는 version 이 다르면 통째로 버려서, 그 문장은 다시는 모델 검사를 받지 못했다)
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
    doc.l2Done.add(sentence);
    const l2 = res.entities
      .filter((e) => e.sentence === i)
      .map((e) => toDetection(sentence, e))
      .filter((d): d is Detection => d !== null);
    if (l2.length === 0) return;
    const l1 = doc.cache.get(sentence) ?? detectSync(sentence, doc.options());
    doc.cache.set(sentence, filterAndMerge([...l1, ...l2], doc.options()));
  });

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
