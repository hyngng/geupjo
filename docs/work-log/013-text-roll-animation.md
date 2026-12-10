# 첨부 목업의 텍스트 굴림 애니메이션 복원

첨부 HTML의 텍스트 전환 방식만 적용했다. 새 텍스트 복사본은 즉시 보이고, 바뀐 구간은 원본과 같은 `cubic-bezier(.2,.8,.2,1)`, 280ms 이동, 200ms 투명도 전환으로 위아래 굴린다. 두 프레임 뒤 시작하며, 백그라운드 탭에서는 타이머가 시작을 보완한다. 메뉴·배지 UI는 변경하지 않았다.

수정 파일: `extension/entrypoints/content/ui.ts`, `docs/07-animation.md`.

검증: `extension`에서 `node_modules/.bin/tsc.cmd --noEmit`, `node_modules/.bin/vitest.cmd run` (5개 파일, 97개 통과), `node_modules/.bin/wxt.cmd build` 통과.

실제 사이트 화면에서 애니메이션을 눈으로 확인하는 브라우저 회귀 시험은 실행하지 않았다.
