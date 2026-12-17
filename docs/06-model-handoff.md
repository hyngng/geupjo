# 06. 모델: 전달 규칙과 할 일

> 클라이언트가 모델 결과물을 어떻게 받아 쓰는지, 모델 담당이 무엇을 준비해야 하는지.
>
> **최종 모델의 입출력·라벨 순서·후처리 상세 명세와 기대 결과 예문은 [`model-handoff.md`](model-handoff.md)**, 성능은 [`model-metrics.md`](model-metrics.md)에 있다.

## 1. 현재 상태

일반화 대상 탐지용 ONNX 모델이 확장 로컬 실행 경로에 연결되어 있다.

| 항목 | 값 |
| --- | --- |
| 변환 | safetensors → **ONNX int8** |
| 크기 | ONNX int8 **14.7MB** (fp32 56.5MB) |
| 최종 모델 | `l2-onnx-aug-birth-addr-school-final-e6-1215-1131` |
| 성능 | 최종 모델 + 후처리, 웹 입력 최종 평가 재현율 95.2%, 정밀도 97.4% (`model-metrics.md`). 후처리를 빼면 점수가 달라진다 |
| 확장 연결 | 연결됨. 모델 파일은 `extension/public/models/l2-onnx-aug-birth-addr-school-final-e6-1215-1131/` 아래 로컬 보관하며 Git 추적 제외. 후처리는 `src/engine/nerPostprocess.ts` |
| 라벨 | `NAME`, `ADDRESS`, `SCHOOL`, `COMPANY`, `BIRTH` |
| 실행 위치 | offscreen 문서에서 Transformers.js + 로컬 ONNX Runtime Web으로 실행 (브라우저 안, 서버 없음) |

학습·변환 과정의 상세 기록은 `model-plan.md`, `training-01`~`03`에 있다.

## 2. 전달 규칙 (모델 → 클라이언트)

1. 모델은 **`pii-ner` 폴더째** 드라이브에 올린다. 폴더 이름에 **버전과 날짜**를 넣는다. (예: `pii-ner_v2_1210`)
2. 변환은 `model/notebooks/02_onnx_export.ipynb`로 한다. **다음 모델부터는 이 노트북으로 변환한 결과**를 전달한다.
3. 클라이언트는 버전 폴더를 `extension/public/models/`에 넣고, `onnx/model.onnx`를 포함한다. ONNX Runtime Web WASM은 로컬 빌드 자산으로 확장에 포함한다.
4. 모델 파일은 **git에 올리지 않는다.**

## 3. 클라이언트가 모델에 기대하는 것

| 항목 | 기대 |
| --- | --- |
| 입력 | 문장 단위 텍스트 |
| 대상(L2) | 이름, 주소, 학교, 생년월일. 모델은 회사명도 찾지만 클라이언트가 표시 전에 버린다 |
| 개체 범위 | 모델이 예측한 WordPiece 토큰을 문장 원문의 UTF-16 구간으로 복원한다 |
| 마스킹·일반화 결과 형태 | 이름 일반화는 첫 글자만 남기고 나머지를 `*`, 생년월일 일반화는 숫자만 `*`로 바꾸며 날짜 구분자와 단위는 유지한다. 주소 일반화는 `주소`, 회사·학교 일반화는 각각 `회사`, `학교`로 바꾼다 |
| 속도 | 모델 연결 후 L2 대기 상한 250ms. 전체 전송 지연 300ms 목표는 아직 측정하지 않음 |
| L1과 겹칠 때 | 클라이언트 병합 규칙이 L1을 우선한다 |

## 4. 모델 담당 할 일

- [x] **주소 인식 보강** — 도로명 주소 학습 예시 추가 (3차 학습, `training-04`)
- [x] **라벨링할 때 개체 끝의 조사 제외** — 정답 앞뒤 공백 제거, 생년월일 조사는 후처리로 자름
- [x] **라벨별 precision / recall / F1 공유** (발표용, `model-metrics.md`)
- [x] **테스트 문장 10~20개 + 기대 결과** 전달 (`model-handoff.md` 5절)
- [ ] **학습 데이터 출처 정리** — "실제 개인정보로 학습했냐"는 질문에 대비
- [ ] 다음 모델부터 `model/notebooks/02_onnx_export.ipynb`로 변환해 `pii-ner` 폴더째 드라이브에 업로드 (폴더명에 버전_날짜)

## 4-1. 클라이언트 할 일 (최종 모델 반영)

- [x] 최종 모델 zip(`l2-onnx-aug-birth-addr-school-final-e6-1215-1131.zip`)으로 교체
- [x] `model-handoff.md` 3-4절 후처리를 순서대로 구현 (직장명 버리기 → 생년월일 조사 자르기 → 단어·숫자 경계 → 문맥 규칙·구간 넓히기)
- [x] `model-handoff.md` 5절 예문으로 파이썬 참고 구현(`model/scripts/ref_infer.py`)과 결과 비교
- [x] 첫 로딩 시간, 문장당 시간, 메모리 측정 (Transformers.js Node 실행 기준: 로딩 약 0.92초, 문장당 평균 약 9.4ms, RSS 약 141MB)

## 5. 변환 중 만난 문제

| 문제 | 원인 | 해결 |
| --- | --- | --- |
| 모델 변환 중 `DLL load failed … 애플리케이션 제어 정책` | Windows 보안이 transformers 5의 `kernels` 패키지를 차단 | `kernels` 삭제 + `use_kernels=False` (변환 스크립트에 반영) |

## 6. 발표 대비

| 예상 질문 | 준비할 것 |
| --- | --- |
| 모델 성능은? | 웹 입력 최종 평가 재현율 95.2%, 정밀도 97.4%, KDPII test 95.5% / 90.8% (`model-metrics.md`) |
| 실제 개인정보로 학습했나? | 학습 데이터 출처 정리 문서 |
| 왜 서버에서 안 돌리나? | 개인정보를 서버로 보내면 모순이다 |
| 모델이 14MB면 느리지 않나? | 확장에 전달한 뒤 첫 로딩·추론 시간을 측정하고, 필요하면 입력창 포커스 시 미리 로딩 |
