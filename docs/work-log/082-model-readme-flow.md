# 모델 README 처리 흐름 그림 수정

- `model/README.md`의 처리 흐름 그림이 실제와 달라 고쳤다.
  - 공공 목록을 쓰는 증강은 주소(`extract_juso_names.py` → `augment_address_v2.py`)와 학교명(`extract_school_names.py` → `augment_school.py`)뿐이다. `augment_birth.py`는 날짜를 무작위로 만든다.
  - `ref_infer.py`는 02 다음 단계가 아니라 ONNX를 불러 쓰는 참고 구현이다. 같은 ONNX를 확장(`nerPostprocess.ts`)도 쓴다.
  - 빠져 있던 `03_onnx_compare.ipynb`(차수별 비교)와 `metrics_eval.py`(KDPII test 지표)를 넣었다.
  - 한글 폭 때문에 GitHub에서 어긋나던 오른쪽 정렬 연결선(`┐`, `┤`)을 없앴다.
- 건드린 파일: `model/README.md`, `docs/work-log/README.md`.
- 검증: 그림에 적은 스크립트·노트북·출력 파일 이름을 실제 파일과 스크립트 docstring으로 대조했다.
