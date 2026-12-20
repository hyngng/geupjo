# 모델 (L2 NER)

입력 글에서 **이름, 상세 주소, 학교명, 생년월일**을 찾는 L2 모델의 학습·변환·평가 코드입니다. KoELECTRA-small-v3에 KDPII와 합성 증강 문장을 파인튜닝하고, int8 ONNX로 줄여 확장 프로그램 안(offscreen 문서)에서 실행합니다. 전화번호·주민번호처럼 모양이 정해진 정보는 L1(규칙) 담당이라 이 모델의 대상이 아닙니다.

## 최종 모델

| 항목 | 값 |
| --- | --- |
| 이름 | `l2-onnx-aug-birth-addr-school-final-e6-1215-1131` |
| 기반 모델 | `monologg/koelectra-small-v3-discriminator` |
| 학습 데이터 | KDPII train + valid, 생년월일·주소·학교명 증강 |
| 학습 설정 | 6 epoch, batch 32, lr 5e-5, warmup 10%, seed 42 |
| 라벨 | `NAME`, `ADDRESS`, `SCHOOL`, `BIRTH`, `COMPANY` (BIO 11개). `COMPANY`는 후처리에서 버림 |
| 형식 · 크기 | ONNX int8 14.7MB, 최대 128토큰, 입력 `input_ids`·`attention_mask` |
| 주 지표 | 웹 입력 평가 세트 기준 재현율 95.2%, 정밀도 97.4% (모든 후처리 적용) |

- 지표 전체(KDPII test, 엄격·느슨 기준, 혼동 행렬, 양자화 비교): [`docs/model-metrics.md`](../docs/model-metrics.md)
- 입출력·토크나이저·후처리 상세 명세와 기대 결과 예문: [`docs/model-handoff.md`](../docs/model-handoff.md)
- **후처리(`scripts/postprocess.py`)를 빼면 위 정밀도가 나오지 않습니다.** 확장 구현은 후처리까지 같이 옮겨야 합니다.

## 폴더 구성

```text
model/
├── notebooks/            # 학습(01), ONNX 변환(02), 모델 비교(03). Colab에서 실행
├── scripts/              # 데이터 변환·증강, 참고 추론, 후처리, 채점
├── eval/web_test/        # 웹 입력 평가 세트 (web_test_final.jsonl만 저장소에 있음)
├── data/                 # KDPII 원본, 변환·증강 결과, 공공 목록  ── git 제외
└── models/               # 학습 결과(trained/)와 ONNX(onnx/) zip   ── git 제외
```

모델 파일, 데이터, `l2-*` zip은 저장소에 올리지 않습니다(`.gitignore`). 최종 모델 zip은 팀 드라이브로 전달합니다.

## 처리 흐름

```text
[데이터 준비]
KDPII json ─▶ convert_bio.py ─▶ train / valid / test.jsonl
(무작위 날짜) ─▶ augment_birth.py ─▶ aug_birth.jsonl
주소 DB ─▶ extract_juso_names.py ─▶ augment_address_v2.py ─▶ aug_address.jsonl
학교 목록 ─▶ extract_school_names.py ─▶ augment_school.py ─▶ aug_school.jsonl

[학습·변환] Colab
train·valid.jsonl + aug_*.jsonl ─▶ 01_baseline_train.ipynb ─▶ 02_onnx_export.ipynb ─▶ ONNX int8
03_onnx_compare.ipynb: 차수별 모델 비교·채택

[추론] ONNX int8을 쓰는 곳
- ref_infer.py + postprocess.py : 파이썬 참고 구현
- extension/src/engine/nerPostprocess.ts : 확장 구현, 참고 구현과 같은 결과로 테스트 고정

[평가] ref_infer.py를 불러 씀
- predict_ref.py ─▶ score_spans.py : 웹 입력 평가 (주 지표)
- metrics_eval.py : KDPII test 추가 지표
```

### 1. 데이터 준비

| 스크립트 | 하는 일 | 출력 |
| --- | --- | --- |
| `convert_bio.py` | KDPII에서 L2 5개 항목 구간을 뽑아 학습 형식으로 바꾸고, 원본과 일치하는지 검증 | `data/out/{train,valid,test}.jsonl` |
| `extract_juso_names.py` | 행정안전부 도로명주소 DB에서 도로·동·건물 **이름만** 추출 (번호는 뽑지 않음) | `data/juso/names.json` |
| `extract_school_names.py` | 학교 표준데이터에서 정식·줄인 학교 이름 추출, 학습/평가용 분리 | `data/school/school_names.json` |
| `augment_birth.py` | 생년월일 형식 보강, 생일 아닌 날짜·숫자 반례 | `data/out/aug_birth.jsonl` |
| `augment_address_v2.py` | 도로명+번호, 건물+동호수, N층 M호 상세 주소 합성 | `data/out/aug_address.jsonl` |
| `augment_school.py` | 학교명 양성(정식·줄임·별칭)과 장소로 쓰인 학교 반례 | `data/out/aug_school.jsonl` |

증강 문장의 이름·주소·날짜는 모두 지어낸 값입니다. 증강은 train에만 더하고 valid·test는 바꾸지 않습니다.

### 2. 학습과 변환 (Colab)

1. `notebooks/01_baseline_train.ipynb` — `train.jsonl`, `valid.jsonl`, 증강 jsonl을 올리고 `USE_AUG_*` 스위치로 고릅니다. 결과 `l2-koelectra-small-<태그>-<시각>.zip`
2. `notebooks/02_onnx_export.ipynb` — 학습 zip을 ONNX로 바꾸고 int8 동적 양자화. fp32·int8 점수와 속도를 비교합니다. 결과 `l2-onnx-<태그>.zip`
3. `notebooks/03_onnx_compare.ipynb` — ONNX 모델 두 개를 valid와 함정 평가 세트로 비교합니다(차수별 채택 판단에 사용).

### 3. 추론과 후처리 (확장 구현의 기준)

```bash
python model/scripts/ref_infer.py <ONNX 폴더> "검사할 문장"
python model/scripts/postprocess.py   # 후처리 자체 테스트, "ok" 출력
```

- `ref_infer.py`: 외부 토크나이저 라이브러리 없이 `tokenizer.json`만으로 WordPiece 토큰화부터 후처리까지 수행하는 파이썬 참고 구현. 자바스크립트로 옮길 때 이 파일을 따라갑니다.
- `postprocess.py`: 직장명 버리기 → 생년월일 끝 조사 자르기 → 단어·숫자 경계 → 문맥 규칙과 구간 넓히기. 순서와 규칙은 `docs/model-handoff.md` 3-4절이 정본입니다.
- 확장 쪽 구현은 `extension/src/engine/nerPostprocess.ts`이고, `model-handoff.md` 5절 예문으로 이 참고 구현과 같은 결과를 테스트에서 고정합니다. 후처리 규칙을 바꾸면 두 곳을 함께 고칩니다.

### 4. 평가

```bash
# 웹 입력 평가 세트 (주 지표)
python model/scripts/predict_ref.py <ONNX 폴더> model/eval/web_test/web_test_final.jsonl --out pred.jsonl
python model/scripts/score_spans.py model/eval/web_test/web_test_final.jsonl pred.jsonl

# KDPII test 추가 지표 (엄격 F1, 혼동 행렬, 신뢰구간, fp32 vs int8)
python model/scripts/metrics_eval.py <ONNX 폴더> <fp32 폴더> model/data/out/test.jsonl <출력 json>
```

- `predict_ref.py`는 확장과 같이 한 문장씩 실행합니다. `--no-context`는 문맥 규칙 전, `--raw`는 후처리 없이 저장합니다.
- `score_spans.py`는 느슨(주 지표)·엄격 기준, 문장 헛경고율을 함께 냅니다. 여러 예측 파일을 `--names`로 나란히 비교할 수 있습니다.
- 평가 세트는 모델을 고른 뒤 보고용으로 한 번만 썼습니다. 결과를 보고 모델이나 정답을 고치지 않습니다. 작성 규칙은 [`docs/web-testset-guide.md`](../docs/web-testset-guide.md)에 있습니다.

## 환경

- 학습·변환: Colab(GPU), `transformers`, `accelerate`, `onnx`, `onnxruntime`
- 참고 추론·평가: Python 3.10, `numpy`, `onnxruntime`(1.23에서 확인)
- Windows에서 변환 중 `DLL load failed … 애플리케이션 제어 정책`이 나면 `kernels` 패키지를 지우고 `use_kernels=False`로 실행합니다.

## 지킬 것

- 실제 개인정보를 학습·평가·문서에 쓰지 않습니다. 증강과 평가 문장의 값은 모두 가짜입니다.
- KDPII `test.json`과 웹 입력 평가 세트로 모델을 고르거나 고치지 않습니다.
- 데이터 출처와 이용 조건(KDPII CC BY 4.0, 공공데이터)은 [`docs/model-plan.md`](../docs/model-plan.md) 부록 A에 있습니다.

## 더 읽을 문서

| 알고 싶은 것 | 문서 |
| --- | --- |
| 계획, 용어, 목표 기준 | [`model-plan.md`](../docs/model-plan.md) |
| 차수별 학습 결정과 효과 | [`training-08-web-final.md`](../docs/training-08-web-final.md) (개별 차수는 `training-01`~`07`) |
| 최종 지표 | [`model-metrics.md`](../docs/model-metrics.md) |
| 확장에 넣는 법과 남은 할 일 | [`06-model-handoff.md`](../docs/06-model-handoff.md) → [`model-handoff.md`](../docs/model-handoff.md) |
