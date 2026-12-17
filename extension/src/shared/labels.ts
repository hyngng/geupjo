import type { PiiType } from './types';

/** 화면에 표시하는 개인정보 유형 이름. 설정·인페이지 UI가 같은 표기를 쓴다. */
export const PII_LABELS: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};
