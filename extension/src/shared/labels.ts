// 개인정보 종류의 화면 이름 (확인 창·배지 메뉴)
import type { PiiType } from './types';

export const PII_LABEL: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키·비밀번호', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};

