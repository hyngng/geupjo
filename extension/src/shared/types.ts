// 설계 문서 5-4, 6장 기준 공통 타입

export type PiiType =
  // L1
  | 'rrn'        // 주민등록번호
  | 'card'
  | 'account'
  | 'phone'
  | 'email'
  | 'passport'
  | 'vehicle'
  | 'apiKey'
  // L2
  | 'name'
  | 'address'
  | 'company'
  | 'school'
  | 'invoice'    // 송장
  | 'birthdate';

export type Level = 'L1' | 'L2' | 'L3';
export type Action = 'mask' | 'generalize' | 'keep' | 'not_pii';

/** 탐지 결과 하나. start/end 는 원문 기준 위치 (end 미포함) */
export interface Detection {
  type: PiiType;
  level: Level;
  start: number;
  end: number;
  text: string;      // 메모리에서만 사용. 절대 저장·전송하지 않는다.
  score: number;     // 0 ~ 1
  reason: string;    // 사용자에게 보여줄 근거 (예: "Luhn 검증 통과, '카드' 문맥")
  /** 로컬 NER 모델에서 온 탐지. argmax 라벨 판정을 보존하도록 판정 기준을 따로 쓴다. */
  source?: 'ner';
}

export interface Settings {
  schemaVersion: 1;
  enabled: boolean;
  enabledTypes: Record<PiiType, boolean>;
  alertLevel: 'low' | 'normal' | 'high';
  defaultAction: 'mask' | 'generalize';
  domainAllowlist: string[];
  idleDelayMs: number;
  /** 통계 기간. off면 기록하지 않는다. */
  statsPeriod: '7' | '30' | '90' | 'off';
  theme: 'light' | 'dark' | 'system';
  fileScanEnabled: boolean;
}

export const ALL_PII_TYPES: PiiType[] = [
  'rrn', 'card', 'account', 'phone', 'email', 'passport', 'vehicle', 'apiKey',
  'name', 'address', 'company', 'school', 'invoice', 'birthdate',
];
