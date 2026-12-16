# 문구 제외 목록 단일화 및 설정 조작 개선

## 변경

- 문구 규칙은 탐지 제외 화이트리스트만 제공한다. 문구 블랙리스트와 custom 탐지 경로를 제거하고 이전 저장 키는 정리한다.
- 탐지 칩 다크 테마 hover 대비를 고치고, 설정 토글 크기·본문 좌우 여백을 늘렸다.
- 설정 탭 선택 배경을 공유하는 이동 알약으로 바꾸고, 단축키 명세 순서를 원문 복원·마스킹·일반화로 맞췄다.

## 파일

- `extension/entrypoints/options/OptionsApp.tsx`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/entrypoints/content/ui.ts`
- `extension/src/engine/`
- `extension/src/shared/`
- `extension/src/ui/`
- `extension/wxt.config.ts`
- `extension/tests/`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `cd extension && pnpm test` — 결과 기록 예정
- `cd extension && pnpm compile` — 결과 기록 예정
- `git diff --check` — 결과 기록 예정
