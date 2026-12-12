// 콘텐츠 스크립트 안에서만 쓰는 결과 이벤트. window/CustomEvent를 쓰지 않는다.
// 페이지(사이트)가 탐지 결과를 들을 수 없어야 한다.

import type { FileScanResult } from './types';

export type FileScanListener = (result: FileScanResult) => void;

const listeners = new Set<FileScanListener>();

export function onFileScanResult(listener: FileScanListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitFileScanResult(result: FileScanResult): void {
  for (const listener of [...listeners]) {
    try {
      listener(result);
    } catch {
      // 리스너 오류가 스캔이나 다른 리스너를 막지 않는다.
    }
  }
}
