// 입력창(문서) 하나의 상태: 캐시, 버전, 치환 맵. 모두 메모리에만 존재하고 탭이 닫히면 사라진다.

import type { Detection, Settings } from '../../src/shared/types';
import { decisionKey, type Choice, type DecisionMap, type InlineTransition } from '../../src/engine/transform';
import { judge, type DetectOptions } from '../../src/engine';

/** 사용자가 직접 친 기준 텍스트와 그 위의 선택. 확장이 바꾼 글자는 편집기에만 있다. */
export interface Draft {
  baseText: string;
  detections: Detection[];   // baseText 기준 위치
  decisions: DecisionMap;
  batchChoice: Choice | null; // 일괄 적용 의도. 미지원 유형의 마스킹 대체와 구분한다.
  renderedText: string;      // 편집기에 있어야 할 현재 텍스트
  edits: InlineTransition[]; // baseText 기준 편집 (화면 좌표 변환용)
  verifiedText: string;      // writer가 적용 결과를 읽어 확인한 텍스트
  verifiedEdits: InlineTransition[]; // 확인된 텍스트에 실제 반영된 편집만
}

export class DocumentState {
  docId = crypto.randomUUID();
  version = 0;
  text = '';
  /** 선택을 바꾸는 동안만 유지. 직접 입력이 오면 버린다. */
  draft: Draft | null = null;
  /** 아직 끝나지 않은 쓰기 수와 마지막 선택 번호. 중간 상태로 배지가 지워지지 않게 한다. */
  pendingWrites = 0;
  writeToken = 0;
  /** 문장 텍스트 → 그 문장에서 찾은 탐지 (문장 기준 위치) */
  cache = new Map<string, Detection[]>();
  /** NER 모델 원본 결과. 설정/예외가 바뀌면 규칙 탐지와 다시 병합한다. */
  nerCache = new Map<string, Detection[]>();
  nerPending = new Map<string, Promise<void>>();
  /** 현재 전체 텍스트 기준 탐지 결과 */
  detections: Detection[] = [];
  sessionIgnored = new Set<string>();
  pendingL2 = false;
  onChange: (input: HTMLElement) => void = () => {};

  constructor(public settings: Settings, public exceptions: string[]) {}

  options(): DetectOptions {
    return {
      enabledTypes: this.settings.enabledTypes,
      exceptions: this.exceptions,
      sessionIgnored: this.sessionIgnored,
    };
  }

  visibleDetections(detections: Detection[] = this.detections): Detection[] {
    return detections.filter((d) => judge(d, this.settings.alertLevel) !== 'ignore');
  }

  remainingCount(): number {
    const draft = this.draft;
    const visible = this.visibleDetections(draft?.detections);
    if (!draft) return visible.length;
    const verifiedEdits = draft.verifiedText === draft.renderedText ? draft.verifiedEdits : [];
    return countRemainingDetections(visible, draft.decisions, verifiedEdits);
  }

  isBusy(): boolean {
    return this.pendingWrites > 0 || (this.draft !== null && this.draft.renderedText !== this.draft.verifiedText);
  }
}

/** Count the unresolved choices from the same detection snapshot that owns the decisions. */
export function countRemainingDetections(detections: Detection[], decisions: DecisionMap, edits: InlineTransition[]): number {
  return detections.filter((detection) => {
    const choice: Choice | undefined = decisions.get(decisionKey(detection));
    const wasWritten = edits.some((edit) => edit.start === detection.start && edit.end === detection.end);
    return (choice !== 'mask' && choice !== 'generalize') || !wasWritten;
  }).length;
}

/** Keep the requested batch action visible even when unsupported types fell back to masking. */
export function choiceForDraft(
  detections: Detection[],
  decisions: DecisionMap,
  batchChoice: Choice | null,
): Choice | 'mixed' {
  if (batchChoice) return batchChoice;
  const choices = detections.map((detection) => decisions.get(decisionKey(detection)) ?? 'keep');
  const first = choices[0];
  return first && choices.every((choice) => choice === first) ? first : 'mixed';
}
