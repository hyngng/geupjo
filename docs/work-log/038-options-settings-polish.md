# 옵션 여백·탭 모션·문구 제외 정책·단축키 순서

## 변경

- 문구 목록을 제외 화이트리스트로 단일화하고 블랙리스트 탐지·UI·저장 API를 제거했다. 저장된 이전 블랙리스트 키도 정리한다.
- 다크 테마 탐지 칩 hover 대비, 확대된 설정 토글, 본문 좌우 여백을 조정했다.
- 탭 선택 배경을 공유 선택 알약의 위치 계산으로 이동시키고, 단축키 순서를 원문 복원·마스킹·일반화로 정렬했다.

## 파일

- `extension/entrypoints/options/OptionsApp.tsx`
- `extension/entrypoints/content/index.ts`
- `extension/entrypoints/content/state.ts`
- `extension/src/engine/`
- `extension/src/shared/`
- `extension/src/ui/`
- `extension/wxt.config.ts`
- `extension/tests/`
- `docs/04-client-implementation.md`
- `docs/07-animation.md`

## 검증

- `cd extension && pnpm test` — 18개 파일, 176개 테스트 통과
- `cd extension && pnpm compile` — 통과
- `cd extension && pnpm build` — 통과. 생성 manifest에서 단축키 순서 확인, 기존 대형 청크 경고가 출력됨
- `git diff --check` — 통과
