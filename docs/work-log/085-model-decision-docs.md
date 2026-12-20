# 모델 결정 사항을 model-plan으로 정리

- 상세 주소 기준과 직장명 출력 보류 결정이 저장소에 없는 팀 논의 문서(`address-scope-discussion.md`, `workplace-name-discussion.md`)에만 있었고, 코드·문서가 그 문서를 가리키고 있었다.
- 논의 문서는 제안·질문·비교 등 결정 과정이 대부분이라 올리지 않고, 확정된 결정만 정본인 `docs/model-plan.md` 6절 "결정 사항"으로 옮겼다.
  - 직장명: 출력 보류, 모델은 그대로 두고 후처리에서 버림. "팀 논의 중"으로 남아 있던 항목을 갱신했다.
  - 상세 주소: 숫자가 있으면 상세 주소, 숫자 행정동은 경고, 번호 없는 도로명·넓은 지명은 경고 안 함, 기관 안 호실 제외, 정답 구간 방식, 합성 양.
- 참조를 `model-plan.md` 6절로 바꿨다: `postprocess.py`, `augment_address_v2.py`, `make_address_trap_eval.py`의 설명 주석, `03_onnx_compare.ipynb`의 설명 한 줄. `augment_address_v2.py`가 가리키던 주소 평가 결과는 같은 평가 세트를 정리한 `training-04-address-aug.md` 3절로 바꿨다. 코드 동작은 바뀌지 않는다.
- 건드린 파일: `docs/model-plan.md`, 위 스크립트 3개와 노트북 1개, `docs/work-log/README.md`.
- 검증: 추적 파일에서 논의 문서 참조 0건, 수정한 스크립트 문법 검사 통과, `python model/scripts/postprocess.py` 자체 테스트 `ok`, 노트북 JSON 파싱 통과.
