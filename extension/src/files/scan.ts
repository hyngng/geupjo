// 파일에서 찾은 탐지를 기존 엔진 결과 그대로 만든다. NER은 이번 단계에서 넣지 않는다.
// src/engine과 같이 브라우저 API를 쓰지 않아 Vitest로 바로 검증한다.

import { detectSync, judge, type DetectOptions } from '../engine';
import type { Settings } from '../shared/types';
import { MAX_TEXT_CHARS } from './limits';
import type { FileFinding, FileScanCounts } from './types';

export interface TextScanOptions {
  enabledTypes: Settings['enabledTypes'];
  exceptions: string[];
  alertLevel: Settings['alertLevel'];
  blocklisted: boolean;
  /** 테스트에서 상한을 낮추기 위한 값. 기본값은 MAX_TEXT_CHARS. */
  maxChars?: number;
}

export interface TextScanResult {
  detections: FileFinding[];
  counts: FileScanCounts;
  truncated: boolean;
  textLength: number;
}

export function emptyCounts(): FileScanCounts {
  return { total: 0, visible: 0, byType: {}, visibleByType: {} };
}

function countFindings(findings: FileFinding[]): FileScanCounts {
  const counts = emptyCounts();
  for (const finding of findings) {
    counts.total += 1;
    counts.byType[finding.type] = (counts.byType[finding.type] ?? 0) + 1;
    if (finding.verdict !== 'ignore') {
      counts.visible += 1;
      counts.visibleByType[finding.type] = (counts.visibleByType[finding.type] ?? 0) + 1;
    }
  }
  return counts;
}

/**
 * 문서 전체를 한 번에 검사한다. 문장별로 자르면 라벨과 값이 다른 줄에 있을 때
 * 주변 문맥(±20자)이 사라져 계좌번호 같은 항목을 놓치기 때문이다.
 */
export function scanText(raw: string, opts: TextScanOptions): TextScanResult {
  const limit = opts.maxChars ?? MAX_TEXT_CHARS;
  const truncated = raw.length > limit;
  const text = truncated ? raw.slice(0, limit) : raw;

  if (!text.trim()) {
    return { detections: [], counts: emptyCounts(), truncated, textLength: text.length };
  }

  const detectOptions: DetectOptions = {
    enabledTypes: opts.enabledTypes,
    exceptions: opts.exceptions,
    sessionIgnored: new Set<string>(),
  };

  const findings: FileFinding[] = detectSync(text, detectOptions).map((detection) => ({
    ...detection,
    verdict: judge(detection, opts.alertLevel, opts.blocklisted),
  }));

  return {
    detections: findings,
    counts: countFindings(findings),
    truncated,
    textLength: text.length,
  };
}
