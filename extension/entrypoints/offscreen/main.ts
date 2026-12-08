// 설계 문서 5-4: L2 NER 은 offscreen 문서에서 실행한다
// - 모델은 확장 안(public/models/l2)에서만 읽는다. 인터넷에서 받지 않는다 (온디바이스 원칙)
// - ONNX 실행 파일(WASM)도 확장 안(ort/)에서 읽는다. 기본값은 CDN 이라 반드시 바꿔야 한다
// - 요청은 하나씩 차례로 처리한다

import { browser } from 'wxt/browser';
import { AutoModelForTokenClassification, AutoTokenizer, env } from '@huggingface/transformers';
import type { Message, NerEntity, NerResult } from '../../src/shared/messages';
import { decodeBio, refineSpans, tokenOffsets } from '../../src/engine/l2/ner';

const MODEL_ID = 'l2';

/** 모델·WASM 은 빌드 때 넣는 파일이라 WXT 의 경로 타입 목록에 없다 */
const extUrl = (p: string) => (browser.runtime.getURL as (path: string) => string)(p);

env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = extUrl('/models/');
env.useBrowserCache = false; // chrome-extension:// 주소는 Cache API 에 넣을 수 없다
const wasm = env.backends.onnx.wasm!;
wasm.wasmPaths = {
  mjs: extUrl('/ort/ort-wasm-simd-threaded.asyncify.mjs'),
  wasm: extUrl('/ort/ort-wasm-simd-threaded.asyncify.wasm'),
};
wasm.numThreads = 1; // 확장 페이지는 cross-origin isolated 가 아니라 다중 스레드를 쓸 수 없다

interface Loaded {
  // transformers.js 타입이 넓어서 필요한 부분만 쓴다
  tokenizer: (text: string, opts: object) => { input_ids: { data: ArrayLike<bigint | number> } };
  model: (inputs: object) => Promise<{ logits: { dims: number[]; data: Float32Array } }>;
  id2token: string[];
  id2label: Record<string, string>;
  loadMs: number;
}

let loading: Promise<Loaded> | null = null;

function load(): Promise<Loaded> {
  loading ??= (async () => {
    const t0 = performance.now();
    const [tokenizer, model, vocabJson] = await Promise.all([
      AutoTokenizer.from_pretrained(MODEL_ID),
      AutoModelForTokenClassification.from_pretrained(MODEL_ID, { dtype: 'fp32' }), // 파일 이름이 model.onnx (내용은 int8)
      fetch(extUrl('/models/l2/tokenizer.json')).then((r) => r.json()),
    ]);
    const id2token: string[] = [];
    for (const [tok, id] of Object.entries(vocabJson.model.vocab as Record<string, number>)) id2token[id] = tok;
    const id2label = (model as unknown as { config: { id2label: Record<string, string> } }).config.id2label;
    const loadMs = Math.round(performance.now() - t0);
    console.info(`[개인정보 지킴이] L2 모델 준비 완료 ${loadMs}ms`);
    return { tokenizer: tokenizer as unknown as Loaded['tokenizer'], model: model as unknown as Loaded['model'], id2token, id2label, loadMs };
  })();
  loading.catch(() => { loading = null; }); // 실패하면 다음 요청 때 다시 시도
  return loading;
}

async function infer(sentences: string[]): Promise<{ entities: NerEntity[]; inferMs: number }> {
  const m = await load();
  const t0 = performance.now();
  const entities: NerEntity[] = [];
  for (let i = 0; i < sentences.length; i++) {
    const text = sentences[i]!;
    const enc = m.tokenizer(text, { truncation: true, max_length: 512 });
    const tokens = Array.from(enc.input_ids.data, (id) => m.id2token[Number(id)] ?? '[UNK]');
    const { logits } = await m.model(enc);
    const spans = decodeBio(tokenOffsets(text, tokens), logits.data, logits.dims[2]!, m.id2label);
    for (const s of refineSpans(text, spans)) entities.push({ ...s, sentence: i });
  }
  return { entities, inferMs: Math.round(performance.now() - t0) };
}

let queue: Promise<unknown> = Promise.resolve();

browser.runtime.onMessage.addListener((msg: Message, _sender, sendResponse) => {
  if (msg.target !== 'offscreen') return; // 다른 곳으로 가는 메시지는 무시 (응답 채널을 잡지 않는다)

  if (msg.kind === 'NER_WARMUP') {
    load().then(() => sendResponse({ ok: true }), (e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }

  if (msg.kind === 'NER_REQUEST') {
    const base = { reqId: msg.reqId, docId: msg.docId, version: msg.version };
    const job = queue.then(() => infer(msg.sentences));
    queue = job.catch(() => {});
    job.then(
      ({ entities, inferMs }) => sendResponse({ ...base, entities, inferMs } satisfies NerResult),
      (e) => {
        console.warn('[개인정보 지킴이] L2 실패', e);
        sendResponse({ ...base, entities: [], error: String(e) } satisfies NerResult);
      },
    );
    return true;
  }
});
