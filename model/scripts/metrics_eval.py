# 최종 모델 추가 지표: 엄격 기준 F1, 혼동 행렬, 부트스트랩 신뢰구간, fp32 vs int8 (크기·일치율·점수·속도)
# 사용: python metrics_eval.py <onnx 폴더> <fp32 폴더(model.safetensors)> <test.jsonl> <출력 json>
import json, struct, sys, time, re, os
import numpy as np, onnxruntime as ort
from ref_infer import Tok, LABELS, decode, refine

odir, fdir, data, out = sys.argv[1:5]
TYPES = ["NAME", "ADDRESS", "SCHOOL", "BIRTH"]
rows = [json.loads(l) for l in open(data, encoding="utf-8")]
tok = Tok(f"{odir}/tokenizer.json")

# ---- int8 ONNX (단일 스레드: 브라우저 환경에 가깝게)
so = ort.SessionOptions(); so.intra_op_num_threads = 1; so.inter_op_num_threads = 1
sess = ort.InferenceSession(f"{odir}/model.onnx", so, providers=["CPUExecutionProvider"])

# ---- fp32 원본 (safetensors를 numpy로 직접 계산)
def load_st(p):
    f = open(p, "rb"); n = struct.unpack("<Q", f.read(8))[0]; h = json.loads(f.read(n)); base = 8 + n
    raw = open(p, "rb").read(); W = {}
    for k, v in h.items():
        if k == "__metadata__": continue
        a, b = v["data_offsets"]; W[k] = np.frombuffer(raw[base + a:base + b], dtype=np.float32).reshape(v["shape"])
    return W
W = load_st(f"{fdir}/model.safetensors")
def ln(x, w, b, eps=1e-12):
    m = x.mean(-1, keepdims=True); v = ((x - m) ** 2).mean(-1, keepdims=True)
    return (x - m) / np.sqrt(v + eps) * w + b
def erf(x):  # Abramowitz-Stegun 7.1.26 (오차 1.5e-7)
    s = np.sign(x); x = np.abs(x); t = 1 / (1 + 0.3275911 * x)
    y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * np.exp(-x * x)
    return s * y
def gelu(x): return 0.5 * x * (1 + erf(x / np.sqrt(2)))
def lin(x, p): return x @ W[p + ".weight"].T + W[p + ".bias"]
def fp32_logits(ids):
    n = len(ids); E = "electra.embeddings."
    h = W[E + "word_embeddings.weight"][ids] + W[E + "position_embeddings.weight"][:n] + W[E + "token_type_embeddings.weight"][0]
    h = ln(h, W[E + "LayerNorm.weight"], W[E + "LayerNorm.bias"]); h = lin(h, "electra.embeddings_project")
    H, d = 4, 64
    for i in range(12):
        L = f"electra.encoder.layer.{i}."
        q = lin(h, L + "attention.self.query").reshape(n, H, d).transpose(1, 0, 2)
        k = lin(h, L + "attention.self.key").reshape(n, H, d).transpose(1, 0, 2)
        v = lin(h, L + "attention.self.value").reshape(n, H, d).transpose(1, 0, 2)
        a = q @ k.transpose(0, 2, 1) / 8.0; a = np.exp(a - a.max(-1, keepdims=True)); a /= a.sum(-1, keepdims=True)
        c = (a @ v).transpose(1, 0, 2).reshape(n, H * d)
        h = ln(lin(c, L + "attention.output.dense") + h, W[L + "attention.output.LayerNorm.weight"], W[L + "attention.output.LayerNorm.bias"])
        f = lin(gelu(lin(h, L + "intermediate.dense")), L + "output.dense")
        h = ln(f + h, W[L + "output.LayerNorm.weight"], W[L + "output.LayerNorm.bias"])
    return lin(h, "classifier")

def spans_from(lg, offs, text):
    e = np.exp(lg - lg.max(-1, keepdims=True)); p = e / e.sum(-1, keepdims=True)
    return refine(text, decode(p.argmax(-1), p.max(-1), offs))

# ---- 실행 (호출 시간 제한 때문에 구간별로 나눠 저장: 환경변수 CHUNK="시작:끝")
import pickle, glob
if os.environ.get("CHUNK"):
    a, b = map(int, os.environ["CHUNK"].split(":")); sub = rows[a:b]
    res = {"int8": [], "fp32": []}; lat8, latf, ntok = [], [], []; agree = tot = 0
    for r in sub:
        t = r["text"]; ids, offs = tok.encode(t); x = np.array([ids], dtype=np.int64)
        t0 = time.perf_counter(); lg8 = sess.run(["logits"], {"input_ids": x, "attention_mask": np.ones_like(x)})[0][0]; lat8.append((time.perf_counter() - t0) * 1000)
        t0 = time.perf_counter(); lgf = fp32_logits(np.array(ids)); latf.append((time.perf_counter() - t0) * 1000)
        ntok.append(len(ids)); agree += int((lg8.argmax(-1) == lgf.argmax(-1)).sum()); tot += len(ids)
        res["int8"].append(spans_from(lg8, offs, t)); res["fp32"].append(spans_from(lgf, offs, t))
    pickle.dump((res, lat8, latf, ntok, agree, tot), open(f"chunk_{a:05d}.pkl", "wb")); print("chunk done", a, b); sys.exit()
res = {"int8": [], "fp32": []}; lat8, latf, ntok = [], [], []; agree = tot = 0
for f in sorted(glob.glob("chunk_*.pkl")):
    r_, l8, lf, nt, ag, tt = pickle.load(open(f, "rb"))
    res["int8"] += r_["int8"]; res["fp32"] += r_["fp32"]; lat8 += l8; latf += lf; ntok += nt; agree += ag; tot += tt
assert len(res["int8"]) == len(rows), len(res["int8"])

# ---- 채점
def strip(t, a, b):
    while a < b and t[a].isspace(): a += 1
    while b > a and t[b - 1].isspace(): b -= 1
    return a, b
def per_sent(t, gold, pred):
    """유형별 [엄격 tp, 예측 수, 정답 수, 느슨 재현 맞음, 느슨 정밀 맞음]"""
    c = {ty: [0, 0, 0, 0, 0] for ty in TYPES}
    G = [(ty, *strip(t, g["start"], g["end"])) for g in gold for ty in [g["type"]] if ty in TYPES]
    P = [(s["type"], *strip(t, s["start"], s["end"])) for s in pred if s["type"] in TYPES]
    gs = set(G)
    for ty, a, b in P:
        c[ty][1] += 1; c[ty][0] += (ty, a, b) in gs
        c[ty][4] += any(gt == ty and a < gb and b > ga for gt, ga, gb in G)
    for ty, a, b in G:
        c[ty][2] += 1
        cov = set(); [cov.update(range(pa, pb)) for pt, pa, pb in P if pt == ty]
        c[ty][3] += all(i in cov for i in range(a, b) if not t[i].isspace())
    return c
def score(C):
    s = np.sum([C[ty] for ty in TYPES], 0) if isinstance(C, dict) else C
    tp, np_, ng, lr, lp = s
    P = tp / np_ if np_ else 0; R = tp / ng if ng else 0
    return {"strict_P": P, "strict_R": R, "strict_F1": 2 * P * R / (P + R) if P + R else 0,
            "lenient_R": lr / ng, "lenient_P": lp / np_, "lenient_F1": 2 * (lr / ng) * (lp / np_) / ((lr / ng) + (lp / np_))}

report = {}
for name in ["int8", "fp32"]:
    S = [per_sent(r["text"], r["spans"], p) for r, p in zip(rows, res[name])]
    arr = np.array([[s[ty] for ty in TYPES] for s in S])  # [문장, 유형, 5]
    rep = {"all4": score(arr.sum((0, 1)))}
    for i, ty in enumerate(TYPES): rep[ty] = score(arr[:, i].sum(0))
    if name == "int8":
        rng = np.random.default_rng(42); boots = []
        per = arr.sum(1)
        for _ in range(1000):
            boots.append(score(per[rng.integers(0, len(per), len(per))].sum(0)))
        rep["ci95"] = {k: [float(np.percentile([b[k] for b in boots], 2.5)), float(np.percentile([b[k] for b in boots], 97.5))] for k in boots[0]}
    report[name] = rep

# ---- 혼동 행렬 (int8, 후처리 후): 정답 구간마다 가장 많이 겹친 예측 유형
GT = TYPES + ["COMPANY"]; COLS = TYPES + ["놓침"]
cm = {g: {c: 0 for c in COLS} for g in GT}; fa = {c: 0 for c in TYPES}
for r, pred in zip(rows, res["int8"]):
    t = r["text"]
    for g in r["spans"]:
        if g["type"] not in GT: continue
        best, bo = "놓침", 0
        for s in pred:
            o = min(g["end"], s["end"]) - max(g["start"], s["start"])
            if o > bo: best, bo = s["type"], o
        cm[g["type"]][best] += 1
    for s in pred:
        if not any(min(g["end"], s["end"]) > max(g["start"], s["start"]) for g in r["spans"]):
            fa[s["type"]] += 1
report["confusion"] = {"rows": cm, "false_alarm_no_gold": fa}

L8, LF, NT = np.array(lat8), np.array(latf), np.array(ntok)
report["speed"] = {"int8_onnx_1thread_ms": {"mean": L8.mean(), "p50": np.percentile(L8, 50), "p95": np.percentile(L8, 95), "max": L8.max()},
                   "tokens": {"mean": NT.mean(), "max": int(NT.max())},
                   "fp32_numpy_ms_mean_참고용": LF.mean()}
report["size_MB"] = {"fp32_safetensors": os.path.getsize(f"{fdir}/model.safetensors") / 1e6, "int8_onnx": os.path.getsize(f"{odir}/model.onnx") / 1e6}
report["token_argmax_agreement"] = agree / tot
report["sent_span_identical"] = float(np.mean([a == b for a, b in zip([[(s["start"], s["end"], s["type"]) for s in x] for x in res["int8"]], [[(s["start"], s["end"], s["type"]) for s in x] for x in res["fp32"]])]))
json.dump(report, open(out, "w"), ensure_ascii=False, indent=1, default=float)
print(json.dumps(report, ensure_ascii=False, indent=1, default=lambda v: round(float(v), 4)))
