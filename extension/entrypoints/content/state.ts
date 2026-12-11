// 입력창(문서) 하나의 상태: 캐시, 버전, 치환 맵. 모두 메모리에만 존재하고 탭이 닫히면 사라진다.

import type { Detection, Settings } from '../../src/shared/types';
import { ReplacementMap, type DecisionMap, type InlineTransition } from '../../src/engine/transform';
import { judge, type DetectOptions } from '../../src/engine';

/** 사용자가 직접 친 기준 텍스트와 그 위의 선택. 확장이 바꾼 글자는 편집기에만 있다. */
export interface Draft {
  baseText: string;
  detections: Detection[];   // baseText 기준 위치
  decisions: DecisionMap;
  renderedText: string;      // 편집기에 있어야 할 현재 텍스트
  edits: InlineTransition[]; // baseText 기준 편집 (화면 좌표 변환용)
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
  /** 현재 전체 텍스트 기준 탐지 결과 */
  detections: Detection[] = [];
  sessionIgnored = new Set<string>();
  replacements = new ReplacementMap();
  pendingL2 = false;
  /** 지금 L2 요청 중인 문장 / 진행 중인 요청 (검사를 마친 문장은 nerCache 에 있다) */
  l2InFlight = new Set<string>();
  l2Requests = new Set<Promise<void>>();
  onChange: (input: HTMLElement) => void = () => {};

  constructor(public settings: Settings, public exceptions: string[]) {}

  options(): DetectOptions {
    return {
      enabledTypes: this.settings.enabledTypes,
      exceptions: this.exceptions,
      sessionIgnored: this.sessionIgnored,
    };
  }

  isBlocklisted(): boolean {
    return this.settings.domainBlocklist.includes(location.hostname);
  }

  visibleDetections(): Detection[] {
    return this.detections.filter((d) => judge(d, this.settings.alertLevel, this.isBlocklisted()) !== 'ignore');
  }
}
