import type { Detection } from '../../shared/types';
import { around, clamp01, hasAny, isBounded, SCORE } from '../context';

// 자동차 번호판: 12가3456, 123가4567, 구형 지역 표기 서울12가3456 (가운데·지역 뒤 공백 허용)
// 가운데 글자는 실제 번호판에 쓰는 글자만 허용해서 "3학년2020" 같은 오탐을 줄인다
const MID = '가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호';
const REGIONS = '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주';
const VEHICLE = new RegExp(`(?:(?:${REGIONS})\\s?)?\\d{2,3}\\s?[${MID}]\\s?\\d{4}`, 'g');
const POSITIVE = ['차량', '차번호', '번호판', '주차', '자동차', '차 번호', '내 차', '렌트', '출차', '입차'];

export function detectVehicle(text: string): Detection[] {
  const out: Detection[] = [];
  for (const m of text.matchAll(VEHICLE)) {
    const start = m.index!;
    const end = start + m[0].length;
    if (!isBounded(text, start, end)) continue;

    const ctx = around(text, start, end);
    // 보통 '차량' 같은 단어 없이 번호만 쓰므로, 번호판 글자까지 맞으면 문맥 없이도 팝업 대상(0.8)
    let score = SCORE.pattern + SCORE.validated; // 형식 + 번호판 글자 검증
    const reasons = ['차량번호 형식'];
    if (hasAny(ctx, POSITIVE)) { score += SCORE.positiveContext; reasons.push('차량 문맥'); }

    out.push({ type: 'vehicle', level: 'L1', start, end, text: m[0], score: clamp01(score), reason: reasons.join(', ') });
  }
  return out;
}
