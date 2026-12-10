// 개인정보 종류의 화면 이름 (확인 창, 설정 화면이 같이 쓴다)
import type { PiiType } from './types';

export const PII_LABEL: Record<PiiType, string> = {
  rrn: '주민등록번호', card: '카드번호', account: '계좌번호', phone: '전화번호', email: '이메일',
  passport: '여권번호', vehicle: '차량번호', apiKey: 'API 키·비밀번호', name: '이름', address: '주소',
  company: '회사명', school: '학교', invoice: '송장번호', birthdate: '생년월일',
};

/** 설정 화면에 보여 줄 종류 (송장번호는 아직 탐지기가 없어 뺀다) */
export const RULE_TYPES: PiiType[] = ['rrn', 'card', 'account', 'phone', 'email', 'passport', 'vehicle', 'apiKey'];
export const AI_TYPES: PiiType[] = ['name', 'address', 'school', 'company', 'birthdate'];
