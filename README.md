# 개인정보 지킴이
크롬 확장: extension/, 모델: model/, 문서: docs/

## L2 모델 넣기 (이름·주소·학교·회사·생년월일)

모델 파일은 용량 때문에 저장소에 올리지 않습니다 (`.gitignore`). 팀에서 공유받은 `l2-onnx` 폴더를 아래처럼 넣고 빌드합니다.

```
extension/public/models/l2/
├─ config.json
├─ tokenizer.json
├─ tokenizer_config.json
└─ onnx/
   └─ model.onnx        ← l2-onnx 폴더의 model.onnx
```

- 모델 파일이 없어도 확장은 동작합니다. L1(전화번호·이메일 등)만 탐지하고 콘솔에 경고를 남깁니다.
- ONNX 실행 파일(WASM)은 빌드할 때 `node_modules`에서 자동으로 복사됩니다 (`wxt.config.ts`).
- 모델과 실행 파일 모두 확장 안에서만 읽습니다. 인터넷 연결 없이 동작합니다.
