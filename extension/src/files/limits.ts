// 파일 하나를 검사할 때의 상한. 페이지 메인 스레드와 메모리를 보호한다.

/** 텍스트 파일은 앞부분만 읽는다. 이보다 큰 파일은 truncated=true로 남는다. */
export const MAX_READ_BYTES = 2 * 1024 * 1024;

/** L1·L2 탐지에 넣는 최대 글자 수. */
export const MAX_TEXT_CHARS = 500_000;
