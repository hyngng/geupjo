# L2 직장명 개선 실험

## 목적 및 기준
기업명 자체가 아니라 개인의 실제 소속(현재·과거 근무, 가족 등)을 탐지하는 정책을 제안한다. 단순 언급, 서비스 이용, 지원·희망, 소속 부정은 제외한다. 동일 기업 반복 시 소속을 나타내는 위치만 라벨링한다. 정책은 팀 합의 필요.

## 데이터
- KDPII: https://zenodo.org/records/10968609 (원본 train 40,109문장, 직장명 815개). 검토 141개 중 KEEP 78, REMOVE 39, REVIEW 24. REMOVE만 반영하여 776개 유지. 다른 유형 유지.
- 국민연금 가입 사업장 내역: https://www.data.go.kr/data/15083277/fileData.do (2026-11-23 파일). 등록 법인 필터, 법인 표기 제거, 규모별 1,500개 표본, 추가 기업명 포함 학습 풀 1,443개, 평가 풀 150개.
- 증강 6,500문장: 일반 소속 1,000, 혼동 기업 소속 1,000, 간접 소속 500, 단순 언급 1,000, 지원 1,000, 부정 500, 서비스 500, 서로 다른 기업 복합 700, 동일 기업 복합 300. 양성 3,500/음성 3,000.
- 평가 500문장: 미학습 소속/단순 언급 각 150, 주요 소속/서비스/지원·부정/복합 각 50. 양성·음성 각 250. 노트북에서 구조 및 정확 문자열 중복 검사 통과.

## 기존 모델 결과
모델: l2-onnx-aug-birth-addr-school-final-e6-1215-1131. ONNX CPU, max_length=128, BIO argmax, 브라우저 후처리 미적용, COMPANY exact span.

| 지표 | 결과 |
|---|---:|
| TP / FP / FN | 192 / 202 / 58 |
| Precision | 48.73% |
| Recall | 76.80% |
| F1 | 59.63% |
| 문장 정확도 | 54.20% |
| 음성 문장 오탐률 | 56.80% |

| 유형 | 문장 수 | TP | FP | FN | 문장 정확도 |
|---|---:|---:|---:|---:|---:|
| 미학습 소속 | 150 | 123 | 13 | 27 | 82% |
| 미학습 단순 언급 | 150 | 0 | 115 | 0 | 26% |
| 주요 소속 | 50 | 33 | 0 | 17 | 66% |
| 서비스 | 50 | 0 | 6 | 0 | 88% |
| 지원·부정 | 50 | 0 | 25 | 0 | 50% |
| 복합 | 50 | 36 | 43 | 14 | 14% |

## 실행
저장된 Colab 산출물은 팀 내부에서 별도 전달한다. 원본 문장 포함 검토 CSV, 기업명 풀, 학습/평가 JSON, 모델은 이 코드 패키지에 포함하지 않는다. 평가 JSON은 기존 결과 비교를 위해 그대로 사용하는 것을 권장한다. 원본 KDPII와 동일한 풀을 사용한다.

```bash
pip install numpy pandas onnxruntime transformers tqdm
python model/scripts/relabel_company.py --train model/data/train.json --review model/data/company_label_review_completed.csv --output model/data/train_company_relabeled_v1.json
python model/scripts/augment_company.py --train model/data/train.json --valid model/data/valid.json --test model/data/test.json --pool model/data/company_name_pool_v1.json --output model/data/company_aug_v1.json
python model/scripts/make_company_eval.py --train model/data/train.json --valid model/data/valid.json --test model/data/test.json --pool model/data/company_name_pool_v1.json --augmentation model/data/company_aug_v1.json --output model/data/company_eval_v1.json --categories model/data/company_eval_categories_v1.json
python model/scripts/eval_company.py --model PATH_TO_ONNX_FOLDER --eval model/data/company_eval_v1.json --categories model/data/company_eval_categories_v1.json --output-dir model/data/company_baseline
```

`company_common.py`는 공통 모듈이므로 함께 복사한다. ONNX 파일명이 model_quantized.onnx이면 `--onnx-file model_quantized.onnx` 추가. 평가 결과는 모델별 별도 폴더에 저장한다.

## 한계 및 다음 단계
- 기존 생성 로직을 재현하기 위해 조사 처리 v1을 유지했다. 평가 생성 시 노트북의 16개 수정 절차를 재현한다. 음성 문장 및 기타 어미의 의미·문법 검수는 미완료. 서비스 반례는 시간 접두어 변형으로 다양성이 제한된다.
- 미학습은 확인한 KDPII/직장명 증강 기준이며 기존 팀원의 모든 증강 및 사전학습 데이터에 대한 미등장을 보장하지 않는다. 합성 평가 성능은 실제 사용자 성능을 보장하지 않는다.
- 추가 학습은 아직 미실시. 기존 생년월일·주소·학교 증강 유지, 대응 PyTorch 체크포인트 또는 재학습 필요. 기존 KDPII valid/test와 5개 유형 회귀 평가, 동일한 직장명 평가를 실시한다. 평가 데이터는 학습에 사용하지 않는다.
- 코드 문법 검사 완료. 실제 원본/풀/모델 파일은 제공되지 않아 전체 재현 및 팀 학습 코드 호환성은 미검증. 원본과 검토 CSV의 이용 조건 확인 후 팀 내부 공유.
