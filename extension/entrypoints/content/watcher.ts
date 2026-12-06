// 설계 문서 5-3 입력 감시와 선검사
// - IME(한글) 조합 중에는 실행하지 않는다
// - 입력이 멈추면(idleDelayMs) 바뀐 문장만 검사하고 캐시한다
// - L2(NER)는 백그라운드 → offscreen 으로 요청, 최신 요청만 유효

import { browser } from 'wxt/browser';
import type { SiteAdapter } from '../../src/adapters/types';
import type { Detection } from '../../src/shared/types';
import type { Message, NerResponse } from '../../src/shared/messages';
import { detectSync, filterAndMerge, splitSentences } from '../../src/engine';
import type { DocumentState } from './state';

/** MVP(2주차)는 L1만 사용. Step 6에서 NER(offscreen)을 붙이면 true 로 바꾼다 */
export const NER_ENABLED = false;

export function watchInput(input: HTMLElement, adapter: SiteAdapter, doc: DocumentState) {
  let composing = false;
  let timer: number | undefined;

  if (NER_ENABLED) {
    input.addEventListener('focus', () => {
      browser.runtime.sendMessage({ target: 'background', kind: 'NER_WARMUP' } satisfies Message).catch(() => {});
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
  if (!doc.settings.enabled) return;
  const text = adapter.readText(input);
  doc.text = text;
  const version = ++doc.version;

  const sentences = splitSentences(text);
  const missing = sentences.filter((s) => !doc.cache.has(s.text));

  // 1) 동기 탐지: 바뀐 문장만 L1·규칙 (목표 10ms 이내)
  for (const s of missing) doc.cache.set(s.text, detectSync(s.text, doc.options()));
  doc.detections = collect(sentences, doc);
  doc.onChange(input);

  // 2) L2(NER): L1이 확정한 구간을 제외할 수 있도록 문장 단위로 요청
  if (!NER_ENABLED || missing.length === 0) return;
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
