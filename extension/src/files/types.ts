// 파일 첨부 감지 결과 타입. 탐지된 실제 값(text)은 메모리에서만 쓰고 저장·전송하지 않는다.

import type { Verdict } from '../engine';
import type { Detection, PiiType } from '../shared/types';

export type FileKind = 'text' | 'pdf' | 'unsupported';

export type FileScanStatus = 'scanned' | 'skipped' | 'error';

export type FileSkipReason =
  | 'unsupported-type'
  | 'pdf-pending'
  | 'empty'
  | 'binary'
  | 'read-failed'
  | 'scan-failed';

/** 파일 스캔 결과의 탐지 하나. verdict는 알림 대상 판정(popup/review/ignore)이다. */
export interface FileFinding extends Detection {
  verdict: Verdict;
}

/** 결과를 로그·미래 UI에 넘길 때 쓰는 숫자 요약. 문자열(name·address 등)은 들어가지 않는다. */
export interface FileScanCounts {
  total: number;
  visible: number;
  byType: Partial<Record<PiiType, number>>;
  visibleByType: Partial<Record<PiiType, number>>;
}

export interface FileScanResult {
  id: string;
  fileName: string;
  kind: FileKind;
  status: FileScanStatus;
  reason?: FileSkipReason;
  bytes: number;
  textLength: number;
  truncated: boolean;
  /** 이번 단계에서는 NER을 실행하지 않는다. */
  nerApplied: false;
  elapsedMs: number;
  detections: FileFinding[];
  counts: FileScanCounts;
}
