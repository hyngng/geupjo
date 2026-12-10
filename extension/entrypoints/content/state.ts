// 입력창(문서) 하나의 상태: 캐시, 버전, 치환 맵. 모두 메모리에만 존재하고 탭이 닫히면 사라진다.

import type { Detection, Settings } from '../../src/shared/types';
import { ReplacementMap } from '../../src/engine/transform';
import { judge, type DetectOptions } from '../../src/engine';

export class DocumentState {
  docId = crypto.randomUUID();
  version = 0;
  text = '';
  /** 문장 텍스트 → 그 문장에서 찾은 탐지 (문장 기준 위치) */
  cache = new Map<string, Detection[]>();
  /** 현재 전체 텍스트 기준 탐지 결과 */
  detections: Detection[] = [];
  sessionIgnored = new Set<string>();
  replacements = new ReplacementMap();
  pendingL2 = false;
  /** L2 모델 검사를 마친 문장 / 지금 요청 중인 문장 / 진행 중인 요청 */
  l2Done = new Set<string>();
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
