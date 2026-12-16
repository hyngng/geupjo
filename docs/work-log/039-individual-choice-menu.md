# 개별 처리 메뉴를 배지 선택 UI와 통일

감지된 텍스트를 눌렀을 때 표시되는 개별 처리 메뉴가 배지 메뉴와 다른 버튼 스타일을 사용하던 문제를 수정했다. 두 메뉴가 공통 세그먼트 선택 컴포넌트, 선택 알약, 테마 색상, 글자 크기를 사용하도록 했다. 개별 메뉴는 항목별 현재 선택을 표시하며, 지원하지 않는 일반화 선택지는 표시하지 않는다.

변경 파일: `extension/entrypoints/content/ui.ts`, `extension/entrypoints/content/index.ts`, `docs/07-animation.md`.

검증: `extension`에서 로컬 Vitest 실행 파일로 테스트해 18개 파일, 176개 테스트가 통과했고, 로컬 TypeScript 컴파일(`tsc --noEmit`)이 통과했다. `git diff --check`도 통과했다.
