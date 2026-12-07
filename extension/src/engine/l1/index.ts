import type { Detection } from '../../shared/types';
import { detectCard } from './card';
import { detectEmail } from './email';
import { detectPhone } from './phone';
import { detectRrn } from './rrn';

// TODO(팀): account(계좌, 문맥 필수), passport, vehicle, apiKey 를 같은 형식으로 추가
// 각 파일은 detectXxx(text): Detection[] 하나만 내보내고, 테스트를 tests/engine 에 둔다.
const DETECTORS = [detectRrn, detectCard, detectPhone, detectEmail];

export function detectL1(text: string): Detection[] {
  return DETECTORS.flatMap((d) => d(text));
}
