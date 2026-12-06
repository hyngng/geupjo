import type { Detection } from '../../shared/types';
import { detectAccount } from './account';
import { detectApiKey } from './apiKey';
import { detectCard } from './card';
import { detectEmail } from './email';
import { detectPassport } from './passport';
import { detectPhone } from './phone';
import { detectRrn } from './rrn';
import { detectVehicle } from './vehicle';

// 각 파일은 detectXxx(text): Detection[] 하나만 내보내고, 테스트를 tests/engine 에 둔다.
// 겹치는 구간은 mergeDetections 가 점수가 높은 쪽을 남긴다 (점수가 같으면 이 배열 순서가 앞선 쪽)
const DETECTORS = [
  detectApiKey, detectRrn, detectCard, detectPhone, detectEmail,
  detectAccount, detectPassport, detectVehicle,
];

export function detectL1(text: string): Detection[] {
  return DETECTORS.flatMap((d) => d(text));
}
