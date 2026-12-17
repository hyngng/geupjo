import { env, pipeline } from '@huggingface/transformers';
import { browser } from 'wxt/browser';
import { decodeNerTokens, type NerTokenPrediction } from '../../src/engine/ner';
import { refineNerSpans } from '../../src/engine/nerPostprocess';
import type { Message, NerResponse } from '../../src/shared/messages';

const MODEL_ID = 'l2-onnx-aug-birth-addr-school-final-e6-1215-1131';
const wasmUrl = (file: string) => new URL(`wasm/${file}`, browser.runtime.getURL('/offscreen.html')).href;

// 모델·ONNX 런타임은 확장에 동봉한 로컬 파일만 사용한다.
env.allowLocalModels = true;
env.allowRemoteModels = false;
env.useBrowserCache = false;
const wasmBackend = env.backends.onnx.wasm;
if (wasmBackend) {
  wasmBackend.numThreads = 1;
  wasmBackend.wasmPaths = {
    mjs: wasmUrl('ort-wasm-simd-threaded.asyncify.mjs'),
    // Vite emits the pinned ONNX Runtime WASM with this content hash. Keeping this asset
    // reference avoids copying a second 27MB WASM file into public/.
    wasm: new URL('assets/ort-wasm-simd-threaded.asyncify-CxOG5pUO.wasm', browser.runtime.getURL('/offscreen.html')).href,
  };
}

type TokenClassifier = (
  texts: string[],
  options: { aggregation_strategy: 'none'; ignore_labels: string[] },
) => Promise<NerTokenPrediction[][]>;

let classifierPromise: Promise<TokenClassifier> | null = null;

function getClassifier(): Promise<TokenClassifier> {
  if (!classifierPromise) {
    classifierPromise = pipeline('token-classification', MODEL_ID, {
      model_file_name: 'model',
      dtype: 'fp32',
      local_files_only: true,
    }) as unknown as Promise<TokenClassifier>;
    classifierPromise.catch(() => { classifierPromise = null; });
  }
  return classifierPromise;
}

async function infer(message: Extract<Message, { target: 'offscreen'; kind: 'NER_REQUEST' }>): Promise<NerResponse> {
  const classifier = await getClassifier();
  const entities: NerResponse['entities'] = [];
  // 문장을 한 번에 배치하면 패딩과 배치 구성에 따라 int8 모델 점수가 달라질 수 있다.
  // 다른 문장의 길이와 무관하게 같은 결과가 나오도록 문장별로 추론한다.
  for (let sentence = 0; sentence < message.sentences.length; sentence++) {
    const text = message.sentences[sentence] ?? '';
    const [tokens = []] = await classifier([text], { aggregation_strategy: 'none', ignore_labels: [] });
    const spans = refineNerSpans(text, decodeNerTokens(text, tokens));
    for (const span of spans) entities.push({ sentence, ...span });
  }
  return { reqId: message.reqId, docId: message.docId, version: message.version, entities };
}

browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  if (message.target !== 'offscreen') return;
  if (message.kind === 'NER_WARMUP') {
    void getClassifier().then(() => sendResponse({ ready: true })).catch(() => sendResponse({ ready: false }));
    return true;
  }
  if (message.kind === 'NER_REQUEST') {
    void infer(message).then(sendResponse).catch(() => sendResponse(null));
    return true;
  }
  if (message.kind === 'PDF_TEXT_REQUEST') {
    void import('../../src/files/pdf')
      .then(({ extractPdfText }) => extractPdfText(new Uint8Array(message.bytes)))
      .then((text) => sendResponse({ reqId: message.reqId, text }))
      .catch(() => sendResponse(null));
    return true;
  }
});
